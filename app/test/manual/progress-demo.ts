/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

// Shows the live status block of a store lookup on a real terminal, without any real lookup.
// Once every game is cached for 30 days (after a full export) the real thing is no longer visible,
// so this runs the real exportLibrary and the real display wiring against a fake store:
// no network, no cache, output in a temporary folder that is removed afterwards.
//
//     node test/manual/progress-demo.ts        (from app/)
//
// Takes about 7 seconds: 30 "uncached" games at 150 ms each, one 2-second wait, 10 cached games.
// Watch for: two lines that update in place, the waiting status around game 12, one very long name
// cut with an ellipsis (game 20), the status changing to "saved from an earlier export" at game 31,
// and the result lines appearing where the block was.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLookupProgress, createProgressDisplay } from '../../src/screen.ts';
import type { StoreClient } from '../../src/store-api.ts';
import { exportLibrary } from '../../src/table/export-library.ts';
import type { GameData } from '../../src/types.ts';

const TOTAL = 40;
const UNCACHED = 30;
const LOOKUP_MS = 150;
const WAIT_AT_APP_ID = 12;
const LONG_NAME_APP_ID = 20;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const longName = 'A very long game title that keeps going '.repeat(Math.ceil(((process.stdout.columns ?? 80) + 40) / 40));
const games: GameData[] = Array.from({ length: TOTAL }, (_, i) => ({
    name: i + 1 === LONG_NAME_APP_ID ? longName : `Invented Game ${i + 1}`,
    steamAppID: i + 1,
    playtime: i % 7,
    lastPlayed: false,
    myAchievements: 0,
    totalAchievements: 0,
}));

function fakeStore(onWait: (seconds: number, reason: string) => void): StoreClient {
    return {
        isCached: appId => appId > UNCACHED,
        async lookup(appId) {
            if (appId <= UNCACHED) {
                if (appId === WAIT_AT_APP_ID) {
                    onWait(2, 'demo: pretending Steam answered HTTP 429');
                    await sleep(2000);
                }
                await sleep(LOOKUP_MS);
            }
            return { status: 'found', data: { developers: ['Demo Studio'], genres: [{ id: '1', description: 'Demo' }] } };
        },
    };
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-demo-'));
try {
    console.log('You can leave this window open and do something else. Ctrl+C stops it; what was looked up so far is kept.');
    console.log('');
    const display = createProgressDisplay();
    const handlers = createLookupProgress(display);
    let result;
    try {
        result = await exportLibrary({
            games,
            format: 'csv',
            steamId: 'demo',
            scrapedAt: new Date(),
            outputDir: dir,
            store: fakeStore(handlers.onWait),
            onProgress: handlers.onProgress,
            log: console.log,
        });
    } finally {
        // Before the result lines, so they take the block's place.
        display.done();
    }
    console.log(`\nDone! Exported ${result.games} games to: ${result.file}`);
    console.log(`${result.withoutStoreData} of them have no store data.`);
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}
