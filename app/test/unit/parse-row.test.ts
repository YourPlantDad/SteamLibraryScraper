/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    parseAchievements,
    parseAppId,
    parseLastPlayed,
    parseListedCount,
    parseLocalisedNumber,
    parsePlaytime,
    parseRows,
} from '../../src/scrape/parse-row.ts';
import type { RawRow } from '../../src/scrape/parse-row.ts';

const now = new Date(2025, 5, 20, 15, 30);
const localMidnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime() / 1000;

describe('parseLocalisedNumber', () => {
    const cases: [string, number | null][] = [
        ['1,003.9', 1003.9],
        ['1.003,9', 1003.9],
        ['1 003,9', 1003.9],
        ['1 003,9', 1003.9],
        ['1 003.9', 1003.9],
        ["1'003.9", 1003.9],
        ['393,2', 393.2],
        ['393.2', 393.2],
        ['1,003', 1003],
        ['1.003', 1003],
        ['12.345', 12345],
        ['12,345.6', 12345.6],
        ['12.345,6', 12345.6],
        ['2,6', 2.6],
        ['0,5', 0.5],
        ['0.500', 0.5],
        ['1.5', 1.5],
        ['12,25', 12.25],
        ['1,234,567', 1234567],
        ['1.234.567', 1234567],
        ['12', 12],
        ['1.2,3.4', null],
        ['', null],
        ['abc', null],
    ];
    for (const [input, expected] of cases) {
        it(`reads ${JSON.stringify(input)} as ${expected}`, () => {
            assert.equal(parseLocalisedNumber(input), expected);
        });
    }
});

describe('parsePlaytime', () => {
    it('reads either decimal convention', () => {
        assert.equal(parsePlaytime('1.003,9 hours'), 1003.9);
        assert.equal(parsePlaytime('1 003,9 hours'), 1003.9);
        assert.equal(parsePlaytime('1 003,9 hours'), 1003.9);
        assert.equal(parsePlaytime('393,2 hours'), 393.2);
        assert.equal(parsePlaytime('393.2 hours'), 393.2);
        assert.equal(parsePlaytime('1,003 hours'), 1003);
        assert.equal(parsePlaytime('1.003 hours'), 1003);
        assert.equal(parsePlaytime('12,345.6 hours'), 12345.6);
        assert.equal(parsePlaytime('12.345,6 hours'), 12345.6);
        assert.equal(parsePlaytime('2,6 hours'), 2.6);
        assert.equal(parsePlaytime('0,5 hours'), 0.5);
        assert.equal(parsePlaytime('12 hours'), 12);
        assert.equal(parsePlaytime('0 hours'), false);
    });
    it('tolerates a label before the number', () => {
        assert.equal(parsePlaytime('TOTAL PLAYED\n1.003,9 hours'), 1003.9);
        assert.equal(parsePlaytime('TOTAL PLAYED\n45 minutes'), 0.75);
    });
    it('reads hours with thousands separators', () => {
        assert.equal(parsePlaytime('1,003.9 hours'), 1003.9);
        assert.equal(parsePlaytime('12 hrs'), 12);
        assert.equal(parsePlaytime('1 hour'), 1);
    });
    it('converts minutes', () => {
        assert.equal(parsePlaytime('45 minutes'), 0.75);
        assert.equal(parsePlaytime('30 mins'), 0.5);
        assert.equal(parsePlaytime('1 min'), 0.02);
    });
    it('is case-insensitive and finds the first number and unit in the text', () => {
        assert.equal(parsePlaytime('Total 2.5 HOURS played'), 2.5);
    });
    it('rounds to two decimals', () => {
        assert.equal(parsePlaytime('1.2345 hours'), 1.23);
    });
    it('is false for null, no match or zero', () => {
        assert.equal(parsePlaytime(null), false);
        assert.equal(parsePlaytime(''), false);
        assert.equal(parsePlaytime('lots'), false);
        assert.equal(parsePlaytime('0 hours'), false);
        assert.equal(parsePlaytime('0 minutes'), false);
    });
});

describe('parseLastPlayed', () => {
    it('reads dates relative to now', () => {
        assert.equal(parseLastPlayed('Today', now), localMidnight(2025, 5, 20));
        assert.equal(parseLastPlayed('Yesterday', now), localMidnight(2025, 5, 19));
    });
    it('reads dated forms with and without a year', () => {
        assert.equal(parseLastPlayed('12 Jun, 2023', now), localMidnight(2023, 5, 12));
        assert.equal(parseLastPlayed('Jun 12', now), localMidnight(2025, 5, 12));
    });
    it('is false for null, Never and anything not understood, never NaN', () => {
        assert.equal(parseLastPlayed(null, now), false);
        assert.equal(parseLastPlayed('Never', now), false);
        assert.equal(parseLastPlayed('whenever', now), false);
        assert.equal(parseLastPlayed('', now), false);
    });
});

describe('parseAchievements', () => {
    it('reads unlocked and total', () => {
        assert.deepEqual(parseAchievements('637/641'), { unlocked: 637, total: 641 });
        assert.deepEqual(parseAchievements('12 / 50'), { unlocked: 12, total: 50 });
        assert.deepEqual(parseAchievements('1,234 / 1,500'), { unlocked: 1234, total: 1500 });
    });
    it('strips group separators inside each number but not the spaces around the slash', () => {
        assert.deepEqual(parseAchievements('1.234 / 5.000'), { unlocked: 1234, total: 5000 });
        assert.deepEqual(parseAchievements('1 234 / 5 000'), { unlocked: 1234, total: 5000 });
        assert.deepEqual(parseAchievements('1 234/5 000'), { unlocked: 1234, total: 5000 });
        assert.deepEqual(parseAchievements('12 / 50'), { unlocked: 12, total: 50 });
    });
    it('is zero otherwise', () => {
        assert.deepEqual(parseAchievements(null), { unlocked: 0, total: 0 });
        assert.deepEqual(parseAchievements('none'), { unlocked: 0, total: 0 });
    });
});

describe('parseListedCount', () => {
    it('reads the first parenthesised integer', () => {
        assert.equal(parseListedCount('All Games (152)'), 152);
        assert.equal(parseListedCount('All Games (1,234) (5)'), 1234);
    });
    it('accepts regional group separators', () => {
        assert.equal(parseListedCount('All Games (1.234)'), 1234);
        assert.equal(parseListedCount('All Games (1 234)'), 1234);
        assert.equal(parseListedCount('All Games (669)'), 669);
    });
    it('is null without one', () => {
        assert.equal(parseListedCount(null), null);
        assert.equal(parseListedCount('All Games'), null);
        assert.equal(parseListedCount('All Games (many)'), null);
    });
});

describe('parseAppId', () => {
    it('reads the digits after /app/', () => {
        assert.equal(parseAppId('https://store.steampowered.com/app/620/Portal_2/'), 620);
        assert.equal(parseAppId('https://steamcommunity.com/app/730'), 730);
    });
    it('is 0 without one', () => {
        assert.equal(parseAppId(null), 0);
        assert.equal(parseAppId('https://example.com/'), 0);
        assert.equal(parseAppId('/app/'), 0);
    });
});

describe('parseRows', () => {
    const row = (overrides: Partial<RawRow>): RawRow => ({
        name: 'Game',
        appHref: null,
        played: null,
        lastPlayed: null,
        achievements: null,
        ...overrides,
    });

    it('maps a full row to GameData', () => {
        const games = parseRows(
            [
                row({
                    name: 'Portal 2',
                    appHref: 'https://store.steampowered.com/app/620/',
                    played: '12 hours',
                    lastPlayed: 'Yesterday',
                    achievements: '10/51',
                }),
            ],
            now,
        );
        assert.deepEqual(games, [
            {
                name: 'Portal 2',
                steamAppID: 620,
                playtime: 12,
                lastPlayed: localMidnight(2025, 5, 19),
                myAchievements: 10,
                totalAchievements: 51,
            },
        ]);
    });

    it('drops rows with no app ID and no stat texts', () => {
        assert.deepEqual(parseRows([row({ name: 'avatar' })], now), []);
    });

    it('keeps a row without an app ID if it has any stat text', () => {
        const games = parseRows([row({ played: '1 hour' })], now);
        assert.equal(games.length, 1);
        assert.equal(games[0]?.steamAppID, 0);
    });

    it('drops later rows repeating an earlier non-zero app ID', () => {
        const games = parseRows(
            [
                row({ name: 'First', appHref: '/app/5' }),
                row({ name: 'Second', appHref: '/app/5' }),
                row({ name: 'Other', appHref: '/app/6' }),
            ],
            now,
        );
        assert.deepEqual(
            games.map((g) => g.name),
            ['First', 'Other'],
        );
    });

    it('does not treat app ID 0 as a duplicate key', () => {
        const games = parseRows([row({ name: 'A', played: '1 hour' }), row({ name: 'B', played: '2 hours' })], now);
        assert.equal(games.length, 2);
    });

    it('names a nameless game "Unknown game"', () => {
        const games = parseRows([row({ name: null, appHref: '/app/7' })], now);
        assert.equal(games[0]?.name, 'Unknown game');
    });
});
