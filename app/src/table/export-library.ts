/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import { UserFacingError } from '../types.ts';
import type { GameData, SteamStoreData } from '../types.ts';
import { lookupCost, lookupStartMessage, STORE_INTERVAL_MS } from '../store-api.ts';
import { formatTimeLeft } from '../text.ts';
import type { LookupProgress, StoreClient } from '../store-api.ts';
import { buildLibraryRows } from './library-rows.ts';
import { toCsv } from './csv.ts';
import { toMarkdownTable } from './markdown-table.ts';

export type LibraryFormat = 'csv' | 'markdown';

export interface ExportLibraryOptions {
    games: GameData[];
    format: LibraryFormat;
    steamId: string;
    scrapedAt: Date;
    outputDir: string;
    /** Give a store client to include store details; omit for the basic export. */
    store?: StoreClient;
    log: (line: string) => void;
    /** Called before each game's lookup. When given, the start and progress lines are not logged. */
    onProgress?: (progress: LookupProgress) => void;
    now?: Date;
}

export interface ExportLibraryResult {
    file: string;
    games: number;
    /** Games exported with empty details (no store page, or the lookup failed). */
    withoutStoreData: number;
}

const PROGRESS_EVERY = 25;

export async function exportLibrary(options: ExportLibraryOptions): Promise<ExportLibraryResult> {
    const { games, store, log, onProgress } = options;
    const now = options.now ?? new Date();

    let storeData: Map<GameData, SteamStoreData | null> | null = null;
    let withoutStoreData = 0;
    if (store) {
        storeData = new Map();
        // Decided once, up front: lookups themselves fill the cache, which would skew a later check.
        const needsLookup = games.map(game => !store.isCached(game.steamAppID));
        const cost = lookupCost(games, store);
        // A caller that passes onProgress shows its own status, and log lines would break it.
        if (cost !== null && !onProgress) log(lookupStartMessage(cost));
        let remaining = needsLookup.filter(Boolean).length;
        for (const [index, game] of games.entries()) {
            onProgress?.({
                done: index + 1,
                total: games.length,
                name: game.name,
                lookupsLeft: remaining,
                msLeft: remaining * STORE_INTERVAL_MS,
            });
            if (needsLookup[index]) remaining -= 1;
            // A line per game would bury the few lines that matter in a library of hundreds.
            if (!onProgress && ((index + 1) % PROGRESS_EVERY === 0 || index + 1 === games.length)) {
                const left = remaining > 0 ? ` (${formatTimeLeft(remaining * STORE_INTERVAL_MS)})` : '';
                log(`[${index + 1}/${games.length}] ${game.name}${left}`);
            }
            const lookup = await store.lookup(game.steamAppID);
            if (lookup.status === 'found') {
                storeData.set(game, lookup.data);
            } else {
                storeData.set(game, null);
                withoutStoreData += 1;
            }
        }
    }

    const rows = buildLibraryRows(games, storeData, now);
    const content =
        options.format === 'csv'
            ? toCsv(rows)
            : toMarkdownTable(rows, { steamId: options.steamId, scrapedAt: options.scrapedAt });

    const extension = options.format === 'csv' ? 'csv' : 'md';
    const file = path.join(options.outputDir, `SteamLibrary_${options.steamId}.${extension}`);
    try {
        fs.mkdirSync(options.outputDir, { recursive: true });
        // The BOM and line endings are part of the content, so nothing may translate them here.
        fs.writeFileSync(file, content, 'utf8');
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EBUSY' || code === 'EPERM') {
            throw new UserFacingError(
                `The file ${file} cannot be written because it is open in another program. Close it there and try again.`,
            );
        }
        throw error;
    }
    return { file, games: games.length, withoutStoreData };
}
