/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LibraryRow } from '../../src/table/library-rows.ts';
import { toMarkdownTable } from '../../src/table/markdown-table.ts';

const INFO = { steamId: 'bob', scrapedAt: new Date(2026, 10, 30, 14, 5) };

function row(overrides: Partial<LibraryRow> = {}): LibraryRow {
    return {
        name: 'Portal',
        steamAppID: 400,
        playtimeHours: 1.5,
        lastPlayed: '2023-07-17',
        achievementsUnlocked: 2,
        achievementsTotal: 4,
        completionPercent: 50,
        storeUrl: 'https://store.steampowered.com/app/400',
        details: null,
        ...overrides,
    };
}

describe('toMarkdownTable', () => {
    it('writes the title, the summary and the header', () => {
        const rows = [
            row({ playtimeHours: 1003.94 }),
            row({ name: 'B', playtimeHours: 0.06 }),
            row({ name: 'C', playtimeHours: 0, lastPlayed: '' }),
        ];
        const lines = toMarkdownTable(rows, INFO).split('\n');
        assert.equal(lines[0], '# Steam library of bob');
        assert.equal(lines[1], '');
        assert.equal(lines[2], '3 games, 2 played, 1004 hours in total. Scraped on 2026-11-30.');
        assert.equal(lines[4], '| Game | Hours | Last played | Achievements | Completion |');
        assert.equal(lines[5], '| --- | ---: | --- | ---: | ---: |');
    });

    it('rounds the total to one decimal', () => {
        const out = toMarkdownTable([row({ playtimeHours: 0.75 }), row({ playtimeHours: 0.75 })], INFO);
        assert.ok(out.includes('1.5 hours in total'));
        assert.ok(toMarkdownTable([row({ playtimeHours: 0.24 })], INFO).includes('0.2 hours in total'));
    });

    it('writes a row with a link, plain hours and the achievements cell', () => {
        const out = toMarkdownTable([row({ name: 'The Binding of Isaac: Rebirth', steamAppID: 250900, storeUrl: 'https://store.steampowered.com/app/250900', playtimeHours: 1003.9, achievementsUnlocked: 637, achievementsTotal: 641, completionPercent: 99 })], INFO);
        assert.ok(out.includes('| [The Binding of Isaac: Rebirth](https://store.steampowered.com/app/250900) | 1003.9 | 2023-07-17 | 637/641 | 99% |\n'));
    });

    it('writes empty cells for a game without a store link, date and achievements', () => {
        const out = toMarkdownTable([row({ name: 'Some Game', storeUrl: '', steamAppID: 0, playtimeHours: 0, lastPlayed: '', achievementsTotal: 0, achievementsUnlocked: 0, completionPercent: null })], INFO);
        assert.ok(out.includes('\n| Some Game | 0 | | | |\n'));
    });

    it('escapes pipes and brackets and removes newlines', () => {
        const out = toMarkdownTable([row({ name: 'A | B [x]' }), row({ name: 'plain | pipe', storeUrl: '' }), row({ name: 'two\nlines' })], INFO);
        assert.ok(out.includes('| [A \\| B \\[x\\]](https://store.steampowered.com/app/400) |'));
        assert.ok(out.includes('| plain \\| pipe |'));
        assert.ok(out.includes('| [two lines]('));
    });

    it('adds Released, Genres and Developers when rows have details', () => {
        const detailed = row({ details: { releaseDate: '2011-11-09', developers: ['Valve', 'X|Y'], publishers: [], genres: ['Action', 'Puzzle'], metacritic: null } });
        const lines = toMarkdownTable([detailed], INFO).split('\n');
        assert.equal(lines[4], '| Game | Hours | Last played | Achievements | Completion | Released | Genres | Developers |');
        assert.equal(lines[5], '| --- | ---: | --- | ---: | ---: | --- | --- | --- |');
        assert.equal(lines[6], '| [Portal](https://store.steampowered.com/app/400) | 1.5 | 2023-07-17 | 2/4 | 50% | 2011-11-09 | Action; Puzzle | Valve; X\\|Y |');
    });

    it('ends with exactly one LF and has no CR', () => {
        const out = toMarkdownTable([row()], INFO);
        assert.ok(out.endsWith('|\n'));
        assert.ok(!out.endsWith('\n\n'));
        assert.ok(!out.includes('\r'));
    });

    it('handles an empty library', () => {
        const out = toMarkdownTable([], INFO);
        assert.ok(out.includes('0 games, 0 played, 0 hours in total.'));
    });
});
