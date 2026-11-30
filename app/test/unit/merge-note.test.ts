/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KEEP_MARKER, mergeNote } from '../../src/notes/merge-note.ts';

const TEMPLATE = [
    '---',
    'playtime: ${playtime}',
    'developers:',
    '${developers}',
    'personalRating: 0',
    'type: game',
    '---',
    'Stats: ${playtime}',
    `%% ${KEEP_MARKER} %%`,
].join('\n');

function generated(playtime: number, developers: string[], marker = true): string {
    return [
        '---',
        `playtime: ${playtime}`,
        'developers:',
        ...developers.map(d => `  - "[[${d}]]"`),
        'personalRating: 0',
        'type: game',
        '---',
        `Stats: ${playtime}`,
        ...(marker ? [`%% ${KEEP_MARKER} %%`] : []),
    ].join('\n');
}

function merge(existing: string, gen: string, template = TEMPLATE): string {
    return mergeNote({ existing, generated: gen, template });
}

describe('mergeNote', () => {
    const existing = [
        '---',
        'playtime: 1',
        'developers:',
        '  - "[[Old]]"',
        '  - "[[Older]]"',
        'personalRating: 9',
        'type: game',
        'myCustom: hello',
        'myList:',
        '  - a',
        '  - b',
        '---',
        'Stats: 1',
        `%% ${KEEP_MARKER} %%`,
        'My own notes',
        '',
        'More notes',
    ].join('\n');

    it('keeps static keys, refreshes computed ones, keeps user-added keys and text below the marker', () => {
        const result = merge(existing, generated(5, ['New']));
        assert.equal(result, [
            '---',
            'playtime: 5',
            'developers:',
            '  - "[[New]]"',
            'personalRating: 9',
            'type: game',
            'myCustom: hello',
            'myList:',
            '  - a',
            '  - b',
            '---',
            'Stats: 5',
            `%% ${KEEP_MARKER} %%`,
            'My own notes',
            '',
            'More notes',
        ].join('\n'));
    });

    it('replaces a multi-line list block as a unit', () => {
        const result = merge(existing, generated(1, ['One', 'Two', 'Three']));
        assert.match(result, /developers:\n {2}- "\[\[One\]\]"\n {2}- "\[\[Two\]\]"\n {2}- "\[\[Three\]\]"\npersonalRating: 9/);
        assert.doesNotMatch(result, /Older/);
    });

    it('uses the generated body when the existing note has no marker', () => {
        const noMarker = existing.replace(`%% ${KEEP_MARKER} %%`, 'gone');
        const result = merge(noMarker, generated(5, ['New']));
        assert.ok(result.endsWith(`Stats: 5\n%% ${KEEP_MARKER} %%`));
        assert.doesNotMatch(result, /My own notes/);
    });

    it('uses the generated body when the generated note has no marker', () => {
        const result = merge(existing, generated(5, ['New'], false));
        assert.ok(result.endsWith('Stats: 5'));
    });

    it('uses the generated frontmatter when the existing note has none', () => {
        const result = merge('Just some text\n', generated(5, ['New']));
        assert.equal(result, generated(5, ['New']));
    });

    it('handles an existing note without frontmatter but with a marker', () => {
        const result = merge(`intro\n${KEEP_MARKER}\nmine`, generated(5, ['New']));
        assert.ok(result.startsWith('---\nplaytime: 5'));
        assert.ok(result.endsWith(`%% ${KEEP_MARKER} %%\nmine`));
    });

    it('treats every key as computed when the template has no frontmatter', () => {
        const result = merge(existing, generated(5, ['New']), 'no frontmatter here');
        assert.match(result, /personalRating: 0/);
        assert.match(result, /myCustom: hello/);
    });

    it('normalises CRLF in every input and returns LF', () => {
        const crlf = (s: string) => s.replace(/\n/g, '\r\n');
        const result = mergeNote({ existing: crlf(existing), generated: crlf(generated(5, ['New'])), template: crlf(TEMPLATE) });
        assert.ok(!result.includes('\r'));
        assert.match(result, /personalRating: 9/);
        assert.match(result, /My own notes\n\nMore notes$/);
    });

    it('is idempotent', () => {
        const gen = generated(5, ['New', 'Other']);
        const once = merge(existing, gen);
        assert.equal(merge(once, gen), once);
        assert.equal(merge(gen, gen), gen);
    });
});
