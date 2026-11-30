/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

// The fixture mirrors the scraper's assumptions about Steam's page; it is not a capture of the
// real page. This test proves collectRows survives Playwright's serialisation and fits parseRows,
// not that Steam still looks like the fixture.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright';
import type { Browser } from 'playwright';
import { extractGames } from '../../src/scrape/scrape-library.ts';
import type { GameData } from '../../src/types.ts';

const fixture = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'games-page.html'), 'utf-8');
const now = new Date(2025, 5, 20, 15, 30);
const localMidnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime() / 1000;

describe('extractGames', () => {
    let browser: Browser;

    before(async () => {
        browser = await chromium.launch();
    });
    after(async () => {
        await browser.close();
    });

    it('extracts the games from the fixture page', async () => {
        const page = await browser.newPage();
        try {
            await page.setContent(fixture);
            const { games, rows } = await extractGames(page, { log: () => {}, now, scrollPauseMs: 10 });
            assert.equal(rows.length, 6);
            assert.deepEqual(rows[0], {
                name: 'Alpha Quest',
                appHref: 'https://steamcommunity.com/app/100/',
                played: '1,003.9 hours',
                lastPlayed: '12 Jun, 2023',
                achievements: '637/641',
            });
            const expected: GameData[] = [
                {
                    name: 'Alpha Quest',
                    steamAppID: 100,
                    playtime: 1003.9,
                    lastPlayed: localMidnight(2023, 5, 12),
                    myAchievements: 637,
                    totalAchievements: 641,
                },
                {
                    name: 'Beta Blocks',
                    steamAppID: 200,
                    playtime: 0.75,
                    lastPlayed: localMidnight(2025, 5, 19),
                    myAchievements: 3,
                    totalAchievements: 10,
                },
                {
                    name: 'Gamma Garden',
                    steamAppID: 300,
                    playtime: false,
                    lastPlayed: false,
                    myAchievements: 0,
                    totalAchievements: 25,
                },
                {
                    name: 'Delta Drive',
                    steamAppID: 400,
                    playtime: 2.5,
                    lastPlayed: localMidnight(2025, 5, 20),
                    myAchievements: 0,
                    totalAchievements: 0,
                },
            ];
            assert.deepEqual(games, expected);
        } finally {
            await page.close();
        }
    });
});
