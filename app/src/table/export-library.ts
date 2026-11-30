/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import { UserFacingError } from '../types.ts';
import type { GameData, SteamStoreData } from '../types.ts';
import { describeLookupCost } from '../store-api.ts';
import type { StoreClient } from '../store-api.ts';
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
    const { games, store, log } = options;
    const now = options.now ?? new Date();

    let storeData: Map<GameData, SteamStoreData | null> | null = null;
    let withoutStoreData = 0;
    if (store) {
        storeData = new Map();
        const cost = describeLookupCost(games, store);
        if (cost !== null) log(cost);
        for (const [index, game] of games.entries()) {
            // A line per game would bury the few lines that matter in a library of hundreds.
            if ((index + 1) % PROGRESS_EVERY === 0 || index + 1 === games.length) {
                log(`[${index + 1}/${games.length}] ${game.name}`);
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
