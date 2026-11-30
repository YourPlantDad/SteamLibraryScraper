/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createStoreClient, lookupCost, lookupStartMessage } from '../../src/store-api.ts';
import type { StoreClientOptions } from '../../src/store-api.ts';

const DAY = 24 * 60 * 60 * 1000;

let dir: string;
let clock: number;
let sleeps: number[];
let waits: Array<[number, string]>;
let requests: string[];

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-api-test-'));
    clock = 1_000_000_000_000;
    sleeps = [];
    waits = [];
    requests = [];
});

afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

type Step = Response | Error;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), { status, headers });
}

function client(steps: Step[], extra: Partial<StoreClientOptions> = {}) {
    const queue = [...steps];
    const fetchImpl = (async (input: string | URL | Request) => {
        requests.push(String(input));
        const step = queue.shift();
        if (!step) throw new Error('unexpected extra request');
        if (step instanceof Error) throw step;
        return step;
    }) as typeof fetch;
    return createStoreClient({
        cacheDir: path.join(dir, 'cache'),
        fetchImpl,
        sleep: async ms => {
            sleeps.push(ms);
            clock += ms;
        },
        now: () => clock,
        onWait: (seconds, reason) => waits.push([seconds, reason]),
        ...extra,
    });
}

const found = (id: number) => json({ [id]: { success: true, data: { name: 'Portal', steam_appid: id, extra: { deep: 1 } } } });
const notFound = (id: number) => json({ [id]: { success: false } });
const cacheFile = (id: number) => path.join(dir, 'cache', `${id}.json`);

describe('createStoreClient', () => {
    it('returns found data, requests the right URL and caches the full object', async () => {
        const store = client([found(400)]);
        assert.equal(store.isCached(400), false);
        const result = await store.lookup(400);
        assert.deepEqual(result, { status: 'found', data: { name: 'Portal', steam_appid: 400, extra: { deep: 1 } } });
        assert.deepEqual(requests, ['https://store.steampowered.com/api/appdetails?appids=400']);
        const cached = JSON.parse(fs.readFileSync(cacheFile(400), 'utf8'));
        assert.equal(cached.fetchedAt, clock);
        assert.deepEqual(cached.data.extra, { deep: 1 });
        assert.equal(store.isCached(400), true);
    });

    it('returns missing for success:false and caches it as null', async () => {
        const store = client([notFound(7)]);
        assert.deepEqual(await store.lookup(7), { status: 'missing' });
        assert.equal(JSON.parse(fs.readFileSync(cacheFile(7), 'utf8')).data, null);
    });

    it('answers from the cache without a request or a sleep', async () => {
        const store = client([found(400)]);
        await store.lookup(400);
        sleeps.length = 0;
        const again = await store.lookup(400);
        assert.equal(again.status, 'found');
        assert.equal(requests.length, 1);
        assert.deepEqual(sleeps, []);
    });

    it('treats an invalid app ID as missing without a request or cache write', async () => {
        const store = client([]);
        for (const id of [0, -3, 1.5, NaN]) assert.deepEqual(await store.lookup(id), { status: 'missing' });
        assert.equal(requests.length, 0);
        assert.equal(fs.existsSync(path.join(dir, 'cache')), false);
        assert.equal(store.isCached(0), true);
    });

    it('expires found entries after 30 days and missing entries after 7', async () => {
        const store = client([found(1), notFound(2), found(1), notFound(2)]);
        await store.lookup(1);
        await store.lookup(2);
        clock += 7 * DAY - 1;
        assert.equal(store.isCached(1), true);
        assert.equal(store.isCached(2), true);
        clock += 1;
        assert.equal(store.isCached(1), true);
        assert.equal(store.isCached(2), false);
        clock += 23 * DAY;
        assert.equal(store.isCached(1), false);
        assert.equal((await store.lookup(1)).status, 'found');
        assert.equal((await store.lookup(2)).status, 'missing');
        assert.equal(requests.length, 4);
    });

    it('treats a corrupt or malformed cache file as not cached', async () => {
        fs.mkdirSync(path.join(dir, 'cache'));
        fs.writeFileSync(cacheFile(5), '{not json');
        fs.writeFileSync(cacheFile(6), JSON.stringify({ fetchedAt: 'yesterday', data: null }));
        fs.writeFileSync(cacheFile(8), JSON.stringify({ fetchedAt: clock, data: 'nope' }));
        const store = client([found(5)]);
        assert.equal(store.isCached(5), false);
        assert.equal(store.isCached(6), false);
        assert.equal(store.isCached(8), false);
        assert.equal((await store.lookup(5)).status, 'found');
        assert.equal(store.isCached(5), true);
    });

    it('waits and retries on 429, then succeeds', async () => {
        const store = client([json({}, 429), json({}, 503), found(9)]);
        const result = await store.lookup(9);
        assert.equal(result.status, 'found');
        assert.equal(requests.length, 3);
        assert.deepEqual(waits.map(w => w[0]), [60, 120]);
        assert.deepEqual(sleeps.filter(ms => ms >= 60000), [60000, 120000]);
    });

    it('honours a larger Retry-After, capped at 300 seconds', async () => {
        const store = client([
            json({}, 429, { 'retry-after': '45' }),
            json({}, 429, { 'retry-after': '10' }),
            json({}, 429, { 'retry-after': '9999' }),
            found(9),
        ]);
        await store.lookup(9);
        assert.deepEqual(waits.map(w => w[0]), [60, 120, 300]);
    });

    it('returns an error and caches nothing when retries run out', async () => {
        const store = client([json({}, 429), json({}, 429), json({}, 500), json({}, 429)]);
        const result = await store.lookup(9);
        assert.equal(result.status, 'error');
        assert.equal(requests.length, 4);
        assert.deepEqual(waits.map(w => w[0]), [60, 120, 180]);
        assert.equal(fs.existsSync(cacheFile(9)), false);
    });

    it('retries a thrown fetch once after 5 seconds, then gives up', async () => {
        const recovers = client([new Error('boom'), found(3)]);
        assert.equal((await recovers.lookup(3)).status, 'found');
        assert.deepEqual(waits.map(w => w[0]), [5]);

        waits.length = 0;
        const fails = client([new Error('down'), new Error('still down')]);
        const result = await fails.lookup(4);
        assert.equal(result.status, 'error');
        assert.deepEqual(waits.map(w => w[0]), [5]);
        assert.equal(fs.existsSync(cacheFile(4)), false);
    });

    it('returns an error for other statuses and unexpected bodies, without caching', async () => {
        const store = client([
            json({}, 403),
            new Response('<html>', { status: 200 }),
            json({ 11: { nope: true } }),
            json({ 12: { success: true } }),
        ]);
        for (const id of [10, 11, 11, 12]) {
            assert.equal((await store.lookup(id)).status, 'error', String(id));
        }
        assert.equal(fs.existsSync(path.join(dir, 'cache')), false);
    });

    it('spaces request starts by the minimum interval, sleeping only the remainder', async () => {
        const store = client([found(1), found(2), found(3)]);
        await store.lookup(1);
        assert.deepEqual(sleeps, []);
        clock += 400;
        await store.lookup(2);
        assert.deepEqual(sleeps, [1100]);
        clock += 5000;
        await store.lookup(3);
        assert.deepEqual(sleeps, [1100]);
    });

    describe('giving up for the run', () => {
        const rateLimited = () => [json({}, 429), json({}, 429), json({}, 429), json({}, 429)];

        it('trips after an exhausted 429 ladder; later lookups make no request, sleep or wait', async () => {
            const store = client([...rateLimited(), found(2)]);
            assert.equal((await store.lookup(1)).status, 'error');
            const requestsBefore = requests.length;
            sleeps.length = 0;
            waits.length = 0;
            const next = await store.lookup(2);
            assert.equal(next.status, 'error');
            assert.match((next as { reason: string }).reason, /gave up/i);
            assert.equal(requests.length, requestsBefore);
            assert.deepEqual(sleeps, []);
            assert.deepEqual(waits, []);
        });

        it('trips after three network-error lookups in a row, not two', async () => {
            const down = () => [new Error('down'), new Error('down')];
            const store = client([...down(), ...down(), ...down(), found(9)]);
            assert.equal((await store.lookup(1)).status, 'error');
            assert.equal((await store.lookup(2)).status, 'error');
            const requestsBefore = requests.length;
            assert.equal(requestsBefore, 4);
            assert.equal((await store.lookup(3)).status, 'error');
            assert.equal(requests.length, 6);
            const after = await store.lookup(9);
            assert.match((after as { reason: string }).reason, /gave up/i);
            assert.equal(requests.length, 6);
        });

        it('is reset by a parseable 200 in between', async () => {
            const down = () => [new Error('down'), new Error('down')];
            const store = client([...down(), ...down(), notFound(5), ...down(), ...down(), found(9)]);
            await store.lookup(1);
            await store.lookup(2);
            assert.deepEqual(await store.lookup(5), { status: 'missing' });
            await store.lookup(3);
            await store.lookup(4);
            assert.equal((await store.lookup(9)).status, 'found');
        });

        it('still serves cache hits after tripping, and isCached is unaffected', async () => {
            const store = client([found(7), ...rateLimited()]);
            await store.lookup(7);
            await store.lookup(1);
            assert.equal(store.isCached(7), true);
            assert.equal(store.isCached(2), false);
            assert.equal((await store.lookup(7)).status, 'found');
            assert.equal((await store.lookup(2)).status, 'error');
        });
    });

    it('honours a custom interval', async () => {
        const store = client([found(1), found(2)], { minIntervalMs: 100 });
        await store.lookup(1);
        await store.lookup(2);
        assert.deepEqual(sleeps, [100]);
    });
});

describe('lookupCost', () => {
    const games = [1, 2, 3].map(id => ({ name: `g${id}`, steamAppID: id, playtime: false as const, lastPlayed: false as const, myAchievements: 0, totalAchievements: 0 }));
    const store = (cached: number[]) => ({ isCached: (id: number) => cached.includes(id), lookup: async () => ({ status: 'missing' as const }) });

    it('counts only uncached games and estimates 1.5 seconds each', () => {
        assert.deepEqual(lookupCost(games, store([1])), { uncached: 2, duration: '0 minutes and 3 seconds' });
        assert.deepEqual(lookupCost(games, store([1, 2])), { uncached: 1, duration: '0 minutes and 2 seconds' });
    });

    it('returns null when everything is cached', () => {
        assert.equal(lookupCost(games, store([1, 2, 3])), null);
    });
});

describe('lookupStartMessage', () => {
    it('words the start of the lookups, with a singular form', () => {
        assert.equal(
            lookupStartMessage({ uncached: 667, duration: '16 minutes and 41 seconds' }),
            'Looking up 667 games in the Steam store. This takes about 16 minutes and 41 seconds; you can leave this window open and do something else.',
        );
        assert.ok(lookupStartMessage({ uncached: 1, duration: 'x' }).startsWith('Looking up 1 game in the Steam store.'));
    });
});
