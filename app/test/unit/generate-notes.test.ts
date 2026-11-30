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
import { generateNotes } from '../../src/notes/generate-notes.ts';
import type { GenerateNotesOptions } from '../../src/notes/generate-notes.ts';
import type { StoreClient, StoreLookup } from '../../src/store-api.ts';
import { UserFacingError } from '../../src/types.ts';
import type { GameData, SteamStoreData } from '../../src/types.ts';

const TEMPLATE = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'templates', 'default-note.md'), 'utf8');
const NOW = new Date(2026, 5, 1, 12);

const STORE_DATA: SteamStoreData = {
    name: 'Portal',
    short_description: 'Solve puzzles<br>with a portal gun &amp; more.\nSecond line.',
    developers: ['Valve'],
    publishers: ['Valve'],
    genres: [{ id: '1', description: 'Action' }],
    release_date: { coming_soon: false, date: '9 Nov, 2011' },
    header_image: 'https://example.com/portal.jpg',
};

let dir: string;
let logs: string[];

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'generate-notes-test-'));
    logs = [];
});

afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

function game(overrides: Partial<GameData> = {}): GameData {
    return { name: 'Portal', steamAppID: 400, playtime: 1.5, lastPlayed: false, myAchievements: 2, totalAchievements: 4, ...overrides };
}

function fakeStore(answer: StoreLookup, cached = false): StoreClient & { calls: number[] } {
    const calls: number[] = [];
    return {
        calls,
        isCached: () => cached,
        lookup: async id => {
            calls.push(id);
            return answer;
        },
    };
}

function run(games: GameData[], store: StoreClient, templateSource = TEMPLATE) {
    const options: GenerateNotesOptions = {
        games,
        templateSource,
        outputDir: path.join(dir, 'notes'),
        store,
        log: line => logs.push(line),
        now: NOW,
    };
    return generateNotes(options);
}

const notePath = (name: string) => path.join(dir, 'notes', `${name}.md`);

describe('generateNotes', () => {
    it('renders the default template with store data', async () => {
        const result = await run([game()], fakeStore({ status: 'found', data: STORE_DATA }));
        assert.equal(result.created, 1);
        assert.equal(result.withoutStoreData, 0);
        assert.deepEqual(result.templateErrors, []);
        const note = fs.readFileSync(notePath('Portal'), 'utf8');
        assert.match(note, /^releaseDate: 2011-11-09$/m);
        assert.match(note, /^title: "\[\[Portal\]\]"$/m);
        assert.match(note, /^> Solve puzzles with a portal gun & more\. Second line\.$/m);
        assert.match(note, /^developers:\n {2}- "\[\[Valve\]\]"$/m);
        assert.match(note, /^playtimeHours: 1\.5$/m);
        assert.match(note, /^completionRate: 50%$/m);
        assert.ok(!note.includes('\r'));
    });

    it('logs the lookup estimate only when something is uncached, and one line per game', async () => {
        await run([game(), game({ name: 'Two', steamAppID: 2 })], fakeStore({ status: 'found', data: STORE_DATA }));
        assert.equal(logs[0], 'Looking up 2 games in the Steam store. This takes about 0 minutes and 3 seconds; you can leave this window open and do something else.');
        assert.equal(logs[1], '[1/2] Portal: created');
        assert.equal(logs[2], '[2/2] Two: created');

        logs.length = 0;
        await run([game()], fakeStore({ status: 'found', data: STORE_DATA }, true));
        assert.equal(logs.length, 1);
        assert.doesNotMatch(logs[0]!, /lookup/);
    });

    it('with onProgress, reports each game before its lookup and logs nothing per game', async () => {
        const games = [1, 2, 3, 4].map(id => game({ name: `G${id}`, steamAppID: id }));
        const calls: number[] = [];
        // Games 2 and 3 are cached, so lookups are due for 1 and 4 only.
        const store: StoreClient = {
            isCached: id => id === 2 || id === 3,
            lookup: async id => {
                calls.push(id);
                return { status: 'missing' };
            },
        };
        const seen: Array<[number, number, string, number, number, number]> = [];
        const result = await generateNotes({
            games,
            templateSource: TEMPLATE,
            outputDir: path.join(dir, 'notes'),
            store,
            log: line => logs.push(line),
            now: NOW,
            onProgress: p => seen.push([p.done, p.total, p.name, p.lookupsLeft, p.msLeft, calls.length]),
        });
        assert.deepEqual(seen, [
            [1, 4, 'G1', 2, 3000, 0],
            [2, 4, 'G2', 1, 1500, 1],
            [3, 4, 'G3', 1, 1500, 2],
            [4, 4, 'G4', 1, 1500, 3],
        ]);
        assert.equal(result.created, 4);
        assert.deepEqual(logs, []);
    });

    it('reports unchanged on a second run with the same input', async () => {
        const store = fakeStore({ status: 'found', data: STORE_DATA });
        await run([game()], store);
        const second = await run([game()], store);
        assert.deepEqual([second.created, second.updated, second.unchanged, second.skipped], [0, 0, 1, 0]);
    });

    it('updates stats while keeping user edits', async () => {
        const store = fakeStore({ status: 'found', data: STORE_DATA });
        await run([game()], store);
        const file = notePath('Portal');
        const edited = fs.readFileSync(file, 'utf8').replace('personalRating: 0', 'personalRating: 9') + '\nMy thoughts: great\n';
        fs.writeFileSync(file, edited.replace(/\n/g, '\r\n'));

        const result = await run([game({ playtime: 7.25 })], store);
        assert.equal(result.updated, 1);
        const note = fs.readFileSync(file, 'utf8');
        assert.match(note, /^personalRating: 9$/m);
        assert.match(note, /^My thoughts: great$/m);
        assert.match(note, /^playtimeHours: 7\.25$/m);
        assert.ok(!note.includes('\r'));
    });

    it('leaves an existing note alone when the store lookup fails', async () => {
        await run([game()], fakeStore({ status: 'found', data: STORE_DATA }));
        const file = notePath('Portal');
        const before = fs.readFileSync(file);
        const result = await run([game({ playtime: 50 })], fakeStore({ status: 'error', reason: 'offline' }));
        assert.equal(result.skipped, 1);
        assert.equal(result.updated, 0);
        assert.ok(before.equals(fs.readFileSync(file)));
    });

    it('writes a new note without store data when the lookup fails or the app is missing', async () => {
        const result = await run(
            [game(), game({ name: 'Other', steamAppID: 5 })],
            { isCached: () => false, lookup: async id => (id === 400 ? { status: 'error', reason: 'x' } : { status: 'missing' }) },
        );
        assert.equal(result.created, 2);
        assert.equal(result.withoutStoreData, 2);
        assert.match(logs.join('\n'), /Portal: created \(no store data\)/);
        assert.match(fs.readFileSync(notePath('Other'), 'utf8'), /^releaseDate: $/m);
    });

    it('gives games that sanitise to the same name separate files', async () => {
        const a = game({ name: 'Doom: Eternal', steamAppID: 2 });
        const b = game({ name: 'Doom Eternal', steamAppID: 1 });
        await run([a, b], fakeStore({ status: 'missing' }));
        assert.deepEqual(fs.readdirSync(path.join(dir, 'notes')).sort(), ['Doom Eternal (2).md', 'Doom Eternal.md']);
    });

    it('throws a UserFacingError for a template syntax error before looking up or writing anything', async () => {
        const store = fakeStore({ status: 'missing' });
        await assert.rejects(run([game()], store, 'title: ${ 1 + }\n'), (error: unknown) => {
            assert.ok(error instanceof UserFacingError);
            assert.match(error.message, /Line 1/);
            return true;
        });
        assert.deepEqual(store.calls, []);
        assert.equal(fs.existsSync(path.join(dir, 'notes')), false);
    });

    it('collects distinct render-time template errors', async () => {
        const result = await run([game(), game({ name: 'B', steamAppID: 2 })], fakeStore({ status: 'missing' }), 'x ${ nope.value }\n');
        assert.equal(result.templateErrors.length, 1);
        assert.match(result.templateErrors[0]!, /nope\.value/);
    });
});
