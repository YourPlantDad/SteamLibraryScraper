/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildLibraryRows } from '../../src/table/library-rows.ts';
import type { GameData, SteamStoreData } from '../../src/types.ts';

const NOW = new Date(2026, 5, 1, 12);

function game(overrides: Partial<GameData> = {}): GameData {
    return { name: 'Portal', steamAppID: 400, playtime: 1.5, lastPlayed: false, myAchievements: 2, totalAchievements: 4, ...overrides };
}

describe('buildLibraryRows', () => {
    it('sorts by playtime descending, then by name ignoring case, never-played last', () => {
        const rows = buildLibraryRows(
            [
                game({ name: 'zeta', playtime: false }),
                game({ name: 'Beta', playtime: 5 }),
                game({ name: 'alpha', playtime: 5 }),
                game({ name: 'Top', playtime: 50 }),
                game({ name: 'Alpha2', playtime: false }),
            ],
            null,
            NOW,
        );
        assert.deepEqual(rows.map(r => r.name), ['Top', 'alpha', 'Beta', 'Alpha2', 'zeta']);
        assert.equal(rows[3]?.playtimeHours, 0);
    });

    it('computes completion as a floor and null without achievements', () => {
        const rows = buildLibraryRows(
            [
                game({ name: 'a', playtime: 3, myAchievements: 2, totalAchievements: 3 }),
                game({ name: 'b', playtime: 2, myAchievements: 0, totalAchievements: 0 }),
                game({ name: 'c', playtime: 1, myAchievements: 637, totalAchievements: 641 }),
            ],
            null,
            NOW,
        );
        assert.deepEqual(rows.map(r => r.completionPercent), [66, null, 99]);
    });

    it('formats lastPlayed as the local calendar date', () => {
        // Built from local parts, so the expectation holds in any time zone.
        const local = new Date(2023, 6, 17, 0, 0, 0);
        const [row] = buildLibraryRows([game({ lastPlayed: Math.floor(local.getTime() / 1000) })], null, NOW);
        assert.equal(row?.lastPlayed, '2023-07-17');
        const [never] = buildLibraryRows([game({ lastPlayed: false })], null, NOW);
        assert.equal(never?.lastPlayed, '');
    });

    it('builds the store URL and leaves it empty for app ID 0', () => {
        const rows = buildLibraryRows([game({ steamAppID: 250900, playtime: 2 }), game({ steamAppID: 0, playtime: 1 })], null, NOW);
        assert.equal(rows[0]?.storeUrl, 'https://store.steampowered.com/app/250900');
        assert.equal(rows[1]?.storeUrl, '');
    });

    it('has no details without a store map', () => {
        assert.equal(buildLibraryRows([game()], null, NOW)[0]?.details, null);
    });

    it('fills details from store data, with the note release-date rule', () => {
        const g = game();
        const data: SteamStoreData = {
            developers: ['Valve'],
            publishers: ['Valve', 'Other'],
            genres: [{ id: '1', description: 'Action' }, { id: '2', description: 'Puzzle' }],
            release_date: { coming_soon: false, date: '9 Nov, 2011' },
            metacritic: { score: 90 },
        };
        const [row] = buildLibraryRows([g], new Map([[g, data]]), NOW);
        assert.deepEqual(row?.details, {
            releaseDate: '2011-11-09',
            developers: ['Valve'],
            publishers: ['Valve', 'Other'],
            genres: ['Action', 'Puzzle'],
            metacritic: 90,
        });
    });

    it('gives empty details for a game whose store data is null or absent from the map', () => {
        const g1 = game({ name: 'a', playtime: 2 });
        const g2 = game({ name: 'b', playtime: 1 });
        const rows = buildLibraryRows([g1, g2], new Map([[g1, null]]), NOW);
        const empty = { releaseDate: '', developers: [], publishers: [], genres: [], metacritic: null };
        assert.deepEqual(rows[0]?.details, empty);
        assert.deepEqual(rows[1]?.details, empty);
    });
});
