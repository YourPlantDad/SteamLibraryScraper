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
import { findLatestScrape, readScrape, scrapeFileName, scrapeTimestamp, writeRawScrape, writeScrape } from '../../src/scrape/scrape-files.ts';
import type { GameData } from '../../src/types.ts';
import { UserFacingError } from '../../src/types.ts';

const game: GameData = {
    name: 'Portal 2',
    steamAppID: 620,
    playtime: 12,
    lastPlayed: false,
    myAchievements: 1,
    totalAchievements: 51,
};

describe('scrape files', () => {
    let dir: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slscraper-scrapes-'));
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    const touch = (name: string, content = '[]') => fs.writeFileSync(path.join(dir, name), content);

    it('formats the file name in local time with zero padding', () => {
        assert.equal(scrapeFileName('bob', new Date(2025, 0, 5, 9, 7)), 'SteamScrape_bob_2025-01-05 0907.json');
    });

    it('writeScrape creates the directory and writes pretty JSON', () => {
        const target = path.join(dir, 'nested', 'raw');
        const file = writeScrape(target, 'bob', [game], new Date(2025, 5, 20, 14, 5));
        assert.equal(file, path.join(target, 'SteamScrape_bob_2025-06-20 1405.json'));
        const text = fs.readFileSync(file, 'utf-8');
        assert.deepEqual(JSON.parse(text), [game]);
        assert.ok(text.includes('\n  {\n    "name"'));
    });

    it('findLatestScrape returns the newest by name, not by modification time', () => {
        touch('SteamScrape_bob_2025-06-20 1405.json');
        touch('SteamScrape_bob_2024-01-01 0000.json');
        touch('SteamScrape_bob_2025-06-19 2359.json');
        const future = new Date(Date.now() + 100000);
        fs.utimesSync(path.join(dir, 'SteamScrape_bob_2024-01-01 0000.json'), future, future);
        assert.equal(findLatestScrape(dir, 'bob'), path.join(dir, 'SteamScrape_bob_2025-06-20 1405.json'));
    });

    it('ignores other IDs, including one that extends this ID', () => {
        touch('SteamScrape_bob_2025-01-01 0000.json');
        touch('SteamScrape_bob_2_2026-01-01 0000.json');
        touch('SteamScrape_alice_2027-01-01 0000.json');
        assert.equal(findLatestScrape(dir, 'bob'), path.join(dir, 'SteamScrape_bob_2025-01-01 0000.json'));
        assert.equal(findLatestScrape(dir, 'bob_2'), path.join(dir, 'SteamScrape_bob_2_2026-01-01 0000.json'));
    });

    it('handles IDs with special characters and ignores unrelated files', () => {
        touch('SteamScrape_a-b_2025-01-01 0000.json');
        touch('SteamScrape_a-b_2025-01-01 0000.json.bak');
        touch('notes.txt');
        assert.equal(findLatestScrape(dir, 'a-b'), path.join(dir, 'SteamScrape_a-b_2025-01-01 0000.json'));
        assert.equal(findLatestScrape(dir, 'a.b'), null);
    });

    it('returns null for a missing directory or no match', () => {
        assert.equal(findLatestScrape(path.join(dir, 'missing'), 'bob'), null);
        assert.equal(findLatestScrape(dir, 'bob'), null);
    });

    it('readScrape round-trips a written scrape', () => {
        const file = writeScrape(dir, 'bob', [game], new Date(2025, 5, 20));
        assert.deepEqual(readScrape(file), [game]);
    });

    it('readScrape rejects malformed content with a UserFacingError naming the file', () => {
        const cases: Record<string, string> = {
            'a.json': 'not json',
            'b.json': '{"name":"x"}',
            'c.json': '[{"name":"x"}]',
            'd.json': '[{"name":1,"steamAppID":2}]',
            'e.json': '[null]',
            'f.json': '["x"]',
        };
        for (const [name, content] of Object.entries(cases)) {
            touch(name, content);
            const file = path.join(dir, name);
            assert.throws(
                () => readScrape(file),
                (error: unknown) => {
                    assert.ok(error instanceof UserFacingError, name);
                    assert.ok(error.message.includes(file), name);
                    return true;
                },
            );
        }
    });

    it('writeRawScrape creates the folder, writes the strings and overwrites the previous file', () => {
        const file = path.join(dir, 'debug', 'raw.json');
        const row = { name: 'A', appHref: '/app/1', played: '1.003,9 hours', lastPlayed: null, achievements: null };
        writeRawScrape(file, { listedCountText: 'All Games (1)', rows: [row] }, new Date(Date.UTC(2025, 5, 20, 12)));
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf-8')), {
            scrapedAt: '2025-06-20T12:00:00.000Z',
            listedCountText: 'All Games (1)',
            rows: [row],
        });
        writeRawScrape(file, { listedCountText: null, rows: [] }, new Date(Date.UTC(2025, 5, 21)));
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf-8')), {
            scrapedAt: '2025-06-21T00:00:00.000Z',
            listedCountText: null,
            rows: [],
        });
    });

    it('readScrape rejects a missing file with a UserFacingError', () => {
        assert.throws(() => readScrape(path.join(dir, 'nope.json')), UserFacingError);
    });

    it('scrapeTimestamp reads the local time from the name, also with an underscore in the ID', () => {
        assert.deepEqual(scrapeTimestamp('SteamScrape_bob_2026-11-30 1405.json'), new Date(2026, 10, 30, 14, 5));
        assert.deepEqual(scrapeTimestamp(path.join(dir, 'SteamScrape_my_id_2_2025-01-02 0003.json')), new Date(2025, 0, 2, 0, 3));
        const now = new Date(2026, 5, 1, 9, 7);
        assert.deepEqual(scrapeTimestamp(scrapeFileName('x_y', now)), now);
    });

    it('scrapeTimestamp returns null for names that do not match', () => {
        assert.equal(scrapeTimestamp('SteamScrape_bob_2026-11-30.json'), null);
        assert.equal(scrapeTimestamp('notes.json'), null);
        assert.equal(scrapeTimestamp('SteamScrape_bob_2026-11-30 1405.txt'), null);
        assert.equal(scrapeTimestamp('SteamScrape_bob_2026-13-45 2575.json'), null);
    });
});
