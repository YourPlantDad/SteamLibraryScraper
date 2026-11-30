/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildNoteContext } from '../../src/notes/note-context.ts';
import type { GameData, SteamStoreData } from '../../src/types.ts';

const NOW = new Date(2026, 5, 1, 12);

function game(overrides: Partial<GameData> = {}): GameData {
    return { name: 'Portal', steamAppID: 400, playtime: 3.5, lastPlayed: false, myAchievements: 1, totalAchievements: 3, ...overrides };
}

function ctx(g: GameData, store: SteamStoreData | null) {
    return buildNoteContext(g, store, 'Portal', NOW);
}

describe('buildNoteContext', () => {
    it('exposes exactly the public keys', () => {
        assert.deepEqual(Object.keys(ctx(game(), null)).sort(), [
            'completionRate', 'formatDuration', 'game', 'isReleased', 'noteName', 'playtime',
            'releaseDateStr', 'steamFeatures', 'storeData', 'summary', 'toWikiLink',
        ]);
    });

    it('maps never-played to zero playtime', () => {
        assert.equal(ctx(game({ playtime: false }), null).playtime, 0);
        assert.equal(ctx(game(), null).playtime, 3.5);
    });

    it('computes a whole-percent completion rate, zero without achievements', () => {
        assert.equal(ctx(game(), null).completionRate, 33);
        assert.equal(ctx(game({ myAchievements: 199, totalAchievements: 200 }), null).completionRate, 99);
        assert.equal(ctx(game({ myAchievements: 200, totalAchievements: 200 }), null).completionRate, 100);
        assert.equal(ctx(game({ totalAchievements: 0, myAchievements: 0 }), null).completionRate, 0);
    });

    it('derives isReleased from the store', () => {
        assert.equal(ctx(game(), null).isReleased, false);
        assert.equal(ctx(game(), { release_date: { coming_soon: false, date: '9 Nov, 2011' } }).isReleased, true);
        assert.equal(ctx(game(), { release_date: { coming_soon: true, date: 'Coming soon' } }).isReleased, false);
    });

    it('formats release dates', () => {
        const date = (text: string | undefined) => ctx(game(), text === undefined ? {} : { release_date: { coming_soon: false, date: text } }).releaseDateStr;
        assert.equal(date('9 Nov, 2011'), '2011-11-09');
        assert.equal(date('Nov 9, 2011'), '2011-11-09');
        assert.equal(date('Coming soon'), 'Coming soon');
        assert.equal(date('Q3 2025'), 'Q3 2025');
        assert.equal(date('2026'), '2026');
        assert.equal(date(undefined), '');
        assert.equal(ctx(game(), null).releaseDateStr, '');
    });

    it('collects store features and full controller support', () => {
        const store: SteamStoreData = { categories: [{ id: 2, description: 'Single-player' }], controller_support: 'full' };
        assert.deepEqual(ctx(game(), store).steamFeatures, ['Single-player', 'Full Controller Support']);
        assert.deepEqual(ctx(game(), null).steamFeatures, []);
    });

    it('turns the description into one line of plain text', () => {
        assert.equal(ctx(game(), { short_description: 'A<br>B &amp; C\n<i>D</i>' }).summary, 'A B & C D');
        assert.equal(ctx(game(), null).summary, '');
    });

    it('writes wiki links as YAML list items with quotes escaped', () => {
        const { toWikiLink } = ctx(game(), null);
        assert.equal(toWikiLink('Valve'), '  - "[[Valve]]"');
        assert.equal(toWikiLink('A "B"'), '  - "[[A \\"B\\"]]"');
        assert.equal(toWikiLink('A\\B"'), '  - "[[A\\\\B\\"]]"');
    });
});
