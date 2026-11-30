/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import type { GameData, SteamStoreData } from './types.ts';
import { formatDuration } from './text.ts';

export type StoreLookup =
    | { status: 'found'; data: SteamStoreData }
    /** Steam has no store page for this app. */
    | { status: 'missing' }
    /** Could not find out; worth retrying another day. */
    | { status: 'error'; reason: string };

export interface StoreClient {
    /** True when `lookup` would answer without a network request. */
    isCached(appId: number): boolean;
    lookup(appId: number): Promise<StoreLookup>;
}

export interface StoreClientOptions {
    cacheDir: string;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    /** Milliseconds since the epoch. */
    now?: () => number;
    minIntervalMs?: number;
    onWait?: (seconds: number, reason: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const FOUND_TTL_MS = 30 * DAY_MS;
const MISSING_TTL_MS = 7 * DAY_MS;
// Steam's limit is per 5 minutes, so the ladder has to outlast that window.
const RATE_LIMIT_WAITS_S = [60, 120, 180];
const FAILURES_BEFORE_GIVING_UP = 3;
const GAVE_UP_REASON = 'Gave up on the Steam store for this run after repeated failures.';

/** ok: Steam answered with parseable JSON. exhausted: out of 429/5xx retries. */
type Verdict = 'ok' | 'failed' | 'exhausted';
const MAX_WAIT_S = 300;
const NETWORK_RETRY_WAIT_S = 5;
const REQUEST_TIMEOUT_MS = 15000;

interface CacheEntry {
    fetchedAt: number;
    data: SteamStoreData | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/** Spacing between live requests; also what the time estimate is based on. */
export const STORE_INTERVAL_MS = 1500;

/** What an export reports before it looks up each game, for a caller that shows progress itself. */
export interface LookupProgress {
    /** 1-based index of the game being handled. */
    done: number;
    total: number;
    name: string;
    /** This game and the later ones that needed a live request when the export started. */
    lookupsLeft: number;
    msLeft: number;
}

export interface LookupCost {
    /** Games that would need a live request. */
    uncached: number;
    /** The estimate for all of them, in words. */
    duration: string;
}

/** What the lookups for these games will cost, or null when everything is already cached. */
export function lookupCost(games: GameData[], store: StoreClient): LookupCost | null {
    const uncached = games.filter(game => !store.isCached(game.steamAppID)).length;
    if (uncached === 0) return null;
    return { uncached, duration: formatDuration(uncached * STORE_INTERVAL_MS) };
}

/** The line shown when lookups start, shared by every export that reaches the store without a prior question. */
export function lookupStartMessage(cost: LookupCost): string {
    const noun = cost.uncached === 1 ? 'game' : 'games';
    return (
        `Looking up ${cost.uncached} ${noun} in the Steam store. This takes about ${cost.duration}; ` +
        'you can leave this window open and do something else.'
    );
}

export function createStoreClient(options: StoreClientOptions): StoreClient {
    const fetchImpl = options.fetchImpl ?? fetch;
    const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
    const now = options.now ?? Date.now;
    const minIntervalMs = options.minIntervalMs ?? STORE_INTERVAL_MS;
    let lastRequestStart: number | null = null;
    // Without this, every remaining game would sit through the whole retry ladder again.
    let consecutiveFailures = 0;
    let gaveUp = false;

    const cacheFile = (appId: number): string => path.join(options.cacheDir, `${appId}.json`);

    function readFresh(appId: number): StoreLookup | null {
        let entry: unknown;
        try {
            entry = JSON.parse(fs.readFileSync(cacheFile(appId), 'utf8'));
        } catch {
            return null;
        }
        if (!isRecord(entry) || typeof entry['fetchedAt'] !== 'number') return null;
        const age = now() - entry['fetchedAt'];
        const data = entry['data'];
        if (isRecord(data)) return age < FOUND_TTL_MS ? { status: 'found', data: data as SteamStoreData } : null;
        if (data === null) return age < MISSING_TTL_MS ? { status: 'missing' } : null;
        return null;
    }

    function writeCache(appId: number, data: SteamStoreData | null): void {
        const entry: CacheEntry = { fetchedAt: now(), data };
        try {
            fs.mkdirSync(options.cacheDir, { recursive: true });
            fs.writeFileSync(cacheFile(appId), JSON.stringify(entry), 'utf8');
        } catch {
            // A cache that cannot be written only costs a repeat request next time.
        }
    }

    async function throttle(): Promise<void> {
        if (lastRequestStart !== null) {
            const remaining = lastRequestStart + minIntervalMs - now();
            if (remaining > 0) await sleep(remaining);
        }
        lastRequestStart = now();
    }

    async function wait(seconds: number, reason: string): Promise<void> {
        options.onWait?.(seconds, reason);
        await sleep(seconds * 1000);
    }

    function interpret(appId: number, body: unknown): StoreLookup {
        const entry = isRecord(body) ? body[String(appId)] : undefined;
        if (!isRecord(entry) || typeof entry['success'] !== 'boolean') {
            return { status: 'error', reason: 'unexpected response from the Steam store' };
        }
        if (!entry['success']) {
            writeCache(appId, null);
            return { status: 'missing' };
        }
        if (!isRecord(entry['data'])) {
            return { status: 'error', reason: 'unexpected response from the Steam store' };
        }
        const data = entry['data'] as SteamStoreData;
        writeCache(appId, data);
        return { status: 'found', data };
    }

    return {
        isCached(appId) {
            if (!Number.isInteger(appId) || appId <= 0) return true;
            return readFresh(appId) !== null;
        },

        async lookup(appId) {
            if (!Number.isInteger(appId) || appId <= 0) return { status: 'missing' };
            const cached = readFresh(appId);
            if (cached) return cached;
            if (gaveUp) return { status: 'error', reason: GAVE_UP_REASON };

            const { result, verdict } = await fetchLive(appId);
            if (verdict === 'ok') consecutiveFailures = 0;
            else {
                consecutiveFailures += 1;
                if (verdict === 'exhausted' || consecutiveFailures >= FAILURES_BEFORE_GIVING_UP) gaveUp = true;
            }
            return result;
        },
    };

    async function fetchLive(appId: number): Promise<{ result: StoreLookup; verdict: Verdict }> {
        const fail = (reason: string, verdict: Verdict = 'failed') => ({
            result: { status: 'error', reason } as StoreLookup,
            verdict,
        });
        const url = `https://store.steampowered.com/api/appdetails?appids=${appId}`;
        let rateLimitRetries = 0;
        let networkRetries = 0;

        for (;;) {
            await throttle();
            let response: Response;
            let text: string | null = null;
            try {
                response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
                if (response.status === 200) text = await response.text();
            } catch (error) {
                if (networkRetries < 1) {
                    networkRetries += 1;
                    await wait(NETWORK_RETRY_WAIT_S, `network error (${errorMessage(error)})`);
                    continue;
                }
                return fail(`network error: ${errorMessage(error)}`);
            }

            if (response.status === 429 || response.status >= 500) {
                if (rateLimitRetries >= RATE_LIMIT_WAITS_S.length) {
                    return fail(`Steam kept answering HTTP ${response.status}`, 'exhausted');
                }
                const retryAfter = Number(response.headers.get('retry-after'));
                const base = RATE_LIMIT_WAITS_S[rateLimitRetries]!;
                const seconds = Math.min(MAX_WAIT_S, Math.max(base, Number.isFinite(retryAfter) ? retryAfter : 0));
                rateLimitRetries += 1;
                await wait(seconds, `Steam answered HTTP ${response.status}`);
                continue;
            }
            if (text === null) return fail(`unexpected HTTP ${response.status}`);

            let body: unknown;
            try {
                body = JSON.parse(text);
            } catch {
                return fail('the Steam store did not answer with JSON');
            }
            return { result: interpret(appId, body), verdict: 'ok' };
        }
    }
}
