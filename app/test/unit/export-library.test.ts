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
import type { StoreClient, StoreLookup } from '../../src/store-api.ts';
import { exportLibrary } from '../../src/table/export-library.ts';
import type { ExportLibraryOptions } from '../../src/table/export-library.ts';
import type { GameData } from '../../src/types.ts';

const SCRAPED_AT = new Date(2026, 10, 30, 14, 5);

let dir: string;
let logs: string[];

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-library-test-'));
    logs = [];
});

afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

function game(overrides: Partial<GameData> = {}): GameData {
    return { name: 'Portal', steamAppID: 400, playtime: 1.5, lastPlayed: false, myAchievements: 2, totalAchievements: 4, ...overrides };
}

function fakeStore(answer: (id: number) => StoreLookup): StoreClient & { calls: number[] } {
    const calls: number[] = [];
    return {
        calls,
        isCached: () => false,
        lookup: async id => {
            calls.push(id);
            return answer(id);
        },
    };
}

function run(games: GameData[], extra: Partial<ExportLibraryOptions> = {}) {
    return exportLibrary({
        games,
        format: 'csv',
        steamId: 'bob',
        scrapedAt: SCRAPED_AT,
        outputDir: path.join(dir, 'out'),
        log: line => logs.push(line),
        ...extra,
    });
}

describe('exportLibrary', () => {
    it('writes the basic CSV without any lookup, creating the folder', async () => {
        const store = fakeStore(() => ({ status: 'missing' }));
        const result = await run([game(), game({ name: 'B', steamAppID: 2 })]);
        assert.equal(result.file, path.join(dir, 'out', 'SteamLibrary_bob.csv'));
        assert.equal(result.games, 2);
        assert.equal(result.withoutStoreData, 0);
        assert.equal(store.calls.length, 0);
        const content = fs.readFileSync(result.file, 'utf8');
        assert.ok(content.startsWith('﻿Name,App ID,'));
        assert.ok(!content.includes('Release date'));
        assert.deepEqual(logs, []);
    });

    it('writes a Markdown file with the .md extension', async () => {
        const result = await run([game()], { format: 'markdown' });
        assert.equal(path.basename(result.file), 'SteamLibrary_bob.md');
        assert.ok(fs.readFileSync(result.file, 'utf8').startsWith('# Steam library of bob\n'));
    });

    it('with a store, adds details and counts games without store data', async () => {
        const store = fakeStore(id =>
            id === 400
                ? { status: 'found', data: { developers: ['Valve'], genres: [{ id: '1', description: 'Action' }] } }
                : id === 2
                  ? { status: 'missing' }
                  : { status: 'error', reason: 'x' },
        );
        const result = await run([game(), game({ name: 'B', steamAppID: 2, playtime: 1 }), game({ name: 'C', steamAppID: 3, playtime: 0.5 })], { store });
        assert.deepEqual(store.calls, [400, 2, 3]);
        assert.equal(result.withoutStoreData, 2);
        const content = fs.readFileSync(result.file, 'utf8');
        assert.ok(content.includes('Release date,Developers,Publishers,Genres,Metacritic'));
        assert.ok(content.includes(',Valve,,Action,'));
        assert.ok(logs[0]?.startsWith('Looking up 3 games in the Steam store. This takes about 0 minutes and 5 seconds;'));
    });

    it('overwrites the file on a second export', async () => {
        await run([game({ name: 'First' })]);
        const result = await run([game({ name: 'Second' })]);
        const content = fs.readFileSync(result.file, 'utf8');
        assert.ok(content.includes('Second'));
        assert.ok(!content.includes('First'));
    });

    it('logs progress only every 25th game and for the last one', async () => {
        const games = Array.from({ length: 60 }, (_, i) => game({ name: `G${i + 1}`, steamAppID: i + 1 }));
        await run(games, { store: fakeStore(() => ({ status: 'missing' })) });
        const progress = logs.filter(line => line.startsWith('['));
        assert.deepEqual(progress, ['[25/60] G25 (less than a minute left)', '[50/60] G50 (less than a minute left)', '[60/60] G60']);
    });

    it('says nothing about lookups when everything is cached', async () => {
        const store = { ...fakeStore(() => ({ status: 'missing' })), isCached: () => true };
        await run([game()], { store });
        assert.deepEqual(logs, ['[1/1] Portal']);
    });

    it('bases the time left on the games that were uncached at the start', async () => {
        const games = Array.from({ length: 100 }, (_, i) => game({ name: `G${i + 1}`, steamAppID: i + 1 }));
        // Games 1-50 are cached, so only 50 lookups are due; after game 75, 25 remain.
        const store = { ...fakeStore(() => ({ status: 'missing' })), isCached: (id: number) => id <= 50 };
        await run(games, { store });
        assert.ok(logs[0]?.startsWith('Looking up 50 games in the Steam store.'));
        const progress = logs.filter(line => line.startsWith('['));
        assert.deepEqual(progress, [
            '[25/100] G25 (about 1 minute left)',
            '[50/100] G50 (about 1 minute left)',
            '[75/100] G75 (less than a minute left)',
            '[100/100] G100',
        ]);
    });

    it('with onProgress, reports each game before its lookup and logs no start or progress lines', async () => {
        const games = Array.from({ length: 30 }, (_, i) => game({ name: `G${i + 1}`, steamAppID: i + 1 }));
        // Games 1-10 are cached, so 20 lookups are due; the count falls only at games that need one.
        const calls: number[] = [];
        const store = {
            isCached: (id: number) => id <= 10,
            lookup: async (id: number): Promise<StoreLookup> => {
                calls.push(id);
                return { status: 'missing' };
            },
        };
        const seen: Array<[number, number, string, number, number, number]> = [];
        await run(games, {
            store,
            onProgress: p => seen.push([p.done, p.total, p.name, p.lookupsLeft, p.msLeft, calls.length]),
        });
        assert.equal(seen.length, 30);
        assert.deepEqual(seen[0], [1, 30, 'G1', 20, 30000, 0]);
        assert.deepEqual(seen[9], [10, 30, 'G10', 20, 30000, 9]);
        assert.deepEqual(seen[10], [11, 30, 'G11', 20, 30000, 10]);
        assert.deepEqual(seen[29], [30, 30, 'G30', 1, 1500, 29]);
        assert.deepEqual(seen.map(s => s[0]), games.map((_, i) => i + 1));
        assert.deepEqual(logs, []);
    });

    it('with onProgress and everything cached, reports no lookups left', async () => {
        const store = { ...fakeStore(() => ({ status: 'missing' })), isCached: () => true };
        const left: number[] = [];
        await run([game(), game({ name: 'B', steamAppID: 2 })], { store, onProgress: p => left.push(p.lookupsLeft) });
        assert.deepEqual(left, [0, 0]);
        assert.deepEqual(logs, []);
    });

    it('turns a locked file into a user-facing error', async () => {
        const outputDir = path.join(dir, 'out');
        fs.mkdirSync(outputDir);
        const original = fs.writeFileSync;
        // Not a real lock: Windows-only to produce, so the failure is injected.
        fs.writeFileSync = (() => {
            throw Object.assign(new Error('busy'), { code: 'EBUSY' });
        }) as typeof fs.writeFileSync;
        try {
            await assert.rejects(run([game()]), (error: Error) => error.name === 'UserFacingError' && /another program/.test(error.message));
        } finally {
            fs.writeFileSync = original;
        }
    });
});
