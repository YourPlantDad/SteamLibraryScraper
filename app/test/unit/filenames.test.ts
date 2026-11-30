/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assignNoteNames, sanitizeFileName } from '../../src/notes/filenames.ts';
import type { GameData } from '../../src/types.ts';

function game(name: string, steamAppID: number): GameData {
    return { name, steamAppID, playtime: false, lastPlayed: false, myAchievements: 0, totalAchievements: 0 };
}

describe('sanitizeFileName', () => {
    it('removes forbidden and control characters', () => {
        assert.equal(sanitizeFileName('A<b>:c"d/e\\f|g?h*i\u0001j'), 'Abcdefghij');
    });

    it('collapses whitespace and strips trailing dots and spaces', () => {
        assert.equal(sanitizeFileName('  Half   Life \t 2 ... '), 'Half Life 2');
    });

    it('cuts to 120 characters and strips again', () => {
        const long = `${'a'.repeat(118)}. . b`;
        const result = sanitizeFileName(long);
        assert.ok(result.length <= 120);
        assert.equal(result, 'a'.repeat(118));
    });

    it('prefixes Windows device names', () => {
        for (const name of ['CON', 'prn', 'Aux', 'NUL', 'COM1', 'com9', 'LPT5']) {
            assert.equal(sanitizeFileName(name), `_${name}`);
        }
        assert.equal(sanitizeFileName('COM0'), 'COM0');
        assert.equal(sanitizeFileName('Console'), 'Console');
    });

    it('can return an empty string', () => {
        assert.equal(sanitizeFileName('???'), '');
        assert.equal(sanitizeFileName('...'), '');
    });
});

describe('assignNoteNames', () => {
    it('uses the sanitised name when it is unique', () => {
        const a = game('Portal: 2', 620);
        assert.equal(assignNoteNames([a]).get(a), 'Portal 2');
    });

    it('falls back for names that sanitise to nothing', () => {
        const a = game('???', 42);
        const b = game('', 0);
        const names = assignNoteNames([a, b]);
        assert.equal(names.get(a), 'Steam app 42');
        assert.equal(names.get(b), 'Unknown game');
    });

    it('gives the lowest app ID the plain name regardless of input order', () => {
        const x = game('Doom', 500);
        const y = game('DOOM', 100);
        const z = game('doom:', 900);
        const forward = assignNoteNames([x, y, z]);
        const backward = assignNoteNames([z, y, x]);
        for (const names of [forward, backward]) {
            assert.equal(names.get(y), 'DOOM');
            assert.equal(names.get(x), 'Doom (500)');
            assert.equal(names.get(z), 'doom (900)');
        }
    });

    it('numbers colliding games without an ID in input order', () => {
        const a = game('Mystery', 0);
        const b = game('Mystery', 0);
        const c = game('Mystery', 0);
        const names = assignNoteNames([a, b, c]);
        assert.deepEqual([names.get(a), names.get(b), names.get(c)], ['Mystery', 'Mystery (2)', 'Mystery (3)']);
    });

    it('numbers games without an ID after one that has an ID', () => {
        const a = game('Mystery', 0);
        const b = game('Mystery', 7);
        const names = assignNoteNames([a, b]);
        assert.equal(names.get(b), 'Mystery');
        assert.equal(names.get(a), 'Mystery (2)');
    });

    it('keeps every name unique case-insensitively, even in odd cases', () => {
        const games = [game('X (5)', 1), game('X', 5), game('X', 9), game('x', 5)];
        const names = [...assignNoteNames(games).values()].map(n => n.toLowerCase());
        assert.equal(new Set(names).size, games.length);
    });
});
