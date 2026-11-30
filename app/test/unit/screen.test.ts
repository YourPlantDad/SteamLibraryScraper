/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    createLookupProgress,
    createProgressDisplay,
    detailsOffer,
    lookupIntroLine,
    lookupStatusLine,
    progressDetailLine,
    waitStatusLine,
} from '../../src/screen.ts';

/**
 * A fake terminal that understands the few sequences node:readline emits here: cursor up (A),
 * cursor down (B), cursor to column (G), erase line (K) and the newline. Tests assert on what it
 * shows, not on the escape codes.
 */
function fakeTerminal(columns?: number) {
    const rows: string[][] = [[]];
    let row = 0;
    let col = 0;
    let writes = 0;
    const put = (char: string) => {
        const line = rows[row]!;
        while (line.length < col) line.push(' ');
        line[col] = char;
        col += 1;
    };
    const stream = {
        ...(columns === undefined ? {} : { columns }),
        write(chunk: string, callback?: () => void) {
            writes += 1;
            const text = String(chunk);
            for (let i = 0; i < text.length; ) {
                const csi = /^\x1b\[(\d*)([ABGK])/.exec(text.slice(i));
                if (csi) {
                    const n = csi[1] === '' ? undefined : Number(csi[1]);
                    if (csi[2] === 'A') row = Math.max(0, row - (n ?? 1));
                    else if (csi[2] === 'B') {
                        row += n ?? 1;
                        while (rows.length <= row) rows.push([]);
                    } else if (csi[2] === 'G') col = Math.max(0, (n ?? 1) - 1);
                    else if (csi[2] === 'K') {
                        // Only "2K" (the whole line) is expected here.
                        assert.equal(n, 2);
                        rows[row] = [];
                    }
                    i += csi[0].length;
                } else if (text[i] === '\n') {
                    row += 1;
                    col = 0;
                    while (rows.length <= row) rows.push([]);
                    i += 1;
                } else {
                    assert.notEqual(text[i], '\x1b', `unexpected escape sequence in ${JSON.stringify(text)}`);
                    const point = String.fromCodePoint(text.codePointAt(i)!);
                    put(point);
                    i += point.length;
                }
            }
            callback?.();
            return true;
        },
    };
    return {
        stream: stream as unknown as NodeJS.WriteStream,
        lines: () => rows.map(r => r.join('').trimEnd()),
        cursor: () => ({ row, col }),
        writeCount: () => writes,
    };
}

describe('createProgressDisplay', () => {
    it('writes two lines on the first update, cursor below them', () => {
        const term = fakeTerminal(40);
        createProgressDisplay(term.stream).update('status', 'detail');
        assert.deepEqual(term.lines().slice(0, 2), ['status', 'detail']);
        assert.deepEqual(term.cursor(), { row: 2, col: 0 });
    });

    it('redraws in place: three updates still show exactly two lines, the latest', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.update('status 1', 'detail 1');
        display.update('status 2', 'detail 2');
        display.update('status 3', 'detail 3');
        assert.deepEqual(term.lines().filter(line => line !== ''), ['status 3', 'detail 3']);
        assert.deepEqual(term.lines().slice(0, 2), ['status 3', 'detail 3']);
        assert.deepEqual(term.cursor(), { row: 2, col: 0 });
    });

    it('cuts a long line to one column less than the width, ending in an ellipsis', () => {
        const term = fakeTerminal(40);
        createProgressDisplay(term.stream).update('x'.repeat(100), 'y'.repeat(39));
        const [status, detail] = term.lines();
        assert.equal(status, `${'x'.repeat(38)}…`);
        assert.equal(status!.length, 39);
        assert.equal(detail, 'y'.repeat(39));
    });

    it('cuts by code point, so an emoji is never split', () => {
        const term = fakeTerminal(10);
        createProgressDisplay(term.stream).update('a', '😀'.repeat(20));
        assert.equal(term.lines()[1], `${'😀'.repeat(8)}…`);
    });

    it('falls back to 79 characters without a width', () => {
        const term = fakeTerminal();
        createProgressDisplay(term.stream).update('x'.repeat(200), 'y');
        assert.equal([...term.lines()[0]!].length, 79);
        assert.ok(term.lines()[0]!.endsWith('…'));
    });

    it('turns control characters into spaces so a name cannot add a row', () => {
        const term = fakeTerminal(40);
        createProgressDisplay(term.stream).update('status', 'one\ntwo\x1b[31m');
        assert.deepEqual(term.lines().slice(0, 3), ['status', 'one two [31m', '']);
    });

    it('leaves no leftover characters when a shorter line follows a longer one', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.update('a very long status line indeed', 'a very long detail line indeed');
        display.update('short', 'tiny');
        assert.deepEqual(term.lines().slice(0, 2), ['short', 'tiny']);
    });

    it('done() empties both lines and puts the cursor back on the first', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.update('status', 'detail');
        display.update('status 2', 'detail 2');
        display.done();
        assert.deepEqual(term.lines().slice(0, 2), ['', '']);
        assert.deepEqual(term.cursor(), { row: 0, col: 0 });
    });

    it('lets later output take the block place after done()', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.update('status', 'detail');
        display.done();
        term.stream.write('Done! Exported 3 games\n');
        assert.deepEqual(term.lines().slice(0, 2), ['Done! Exported 3 games', '']);
    });

    it('done() before any update, or twice, writes nothing', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.done();
        assert.equal(term.writeCount(), 0);
        display.update('s', 'd');
        display.done();
        const writes = term.writeCount();
        display.done();
        assert.equal(term.writeCount(), writes);
    });

    it('draws a fresh block after done()', () => {
        const term = fakeTerminal(40);
        const display = createProgressDisplay(term.stream);
        display.update('a', 'b');
        display.done();
        display.update('c', 'd');
        assert.deepEqual(term.lines().slice(0, 3), ['c', 'd', '']);
    });
});

describe('status wording', () => {
    it('says how long is left while lookups remain', () => {
        assert.equal(
            lookupStatusLine(500, 750_000),
            'Steam store lookup in progress - about 12 minutes and 30 seconds remaining',
        );
    });

    it('does not count down seconds in the last minute', () => {
        assert.equal(lookupStatusLine(30, 45_000), 'Steam store lookup in progress - less than a minute remaining');
        assert.equal(
            lookupStatusLine(40, 60_000),
            'Steam store lookup in progress - about 1 minute and 0 seconds remaining',
        );
    });

    it('says the details are read from the cache when no lookup is left', () => {
        assert.equal(lookupStatusLine(0, 0), 'No lookups left - reading cached Steam store details');
    });

    it('describes a wait', () => {
        assert.equal(
            waitStatusLine(60, 'Steam answered HTTP 429'),
            'The Steam store is not answering (Steam answered HTTP 429) - waiting 60 seconds before trying again',
        );
    });

    it('formats the detail line', () => {
        assert.equal(progressDetailLine({ done: 125, total: 669, name: 'Portal' }), '[125/669] Portal');
    });
});

describe('detailsOffer', () => {
    const intro = "The file can also list each game's release date, genres and developers, taken from the Steam store.";

    it('explains the lookup cost when nothing is cached', () => {
        assert.deepEqual(detailsOffer(669, { uncached: 669, duration: '16 minutes and 43 seconds' }), {
            lines: [
                intro,
                'That takes one lookup per game: about 16 minutes and 43 seconds for your 669 games. The answers are cached for 30 days.',
            ],
            question: 'Add these details? (y/n): ',
        });
    });

    it('says how many are cached when some are', () => {
        assert.deepEqual(detailsOffer(669, { uncached: 57, duration: '1 minute and 26 seconds' }), {
            lines: [
                intro,
                '612 of your 669 games are already cached. The other 57 take about 1 minute and 26 seconds to look up.',
            ],
            question: 'Add remaining details? (y/n): ',
        });
    });

    it('uses the singular for one game left', () => {
        assert.deepEqual(detailsOffer(10, { uncached: 1, duration: '2 seconds' }), {
            lines: [intro, '9 of your 10 games are already cached. The other one takes about 2 seconds to look up.'],
            question: 'Add remaining details? (y/n): ',
        });
    });

    it('says it costs no extra time when everything is cached', () => {
        assert.deepEqual(detailsOffer(669, null), {
            lines: [intro, 'All 669 games are already cached, so this takes no extra time.'],
            question: 'Add these details? (y/n): ',
        });
    });

    it('reads naturally for a library of one game', () => {
        assert.deepEqual(detailsOffer(1, { uncached: 1, duration: '2 seconds' }), {
            lines: [intro, 'That takes one lookup, about 2 seconds. The answer is cached for 30 days.'],
            question: 'Add these details? (y/n): ',
        });
        assert.deepEqual(detailsOffer(1, null), {
            lines: [intro, 'Your game is already cached, so this takes no extra time.'],
            question: 'Add these details? (y/n): ',
        });
    });
});

describe('lookupIntroLine', () => {
    it('names the format', () => {
        assert.equal(lookupIntroLine('csv', 669), 'Exporting 669 games to a CSV file, with details from the Steam store.');
        assert.equal(lookupIntroLine('markdown', 3), 'Exporting 3 games to a Markdown file, with details from the Steam store.');
    });

    it('describes the notes export', () => {
        assert.equal(lookupIntroLine('notes', 669), 'Writing one note per game for 669 games, with details from the Steam store.');
    });
});

describe('createLookupProgress', () => {
    function recorder() {
        const calls: Array<[string, string]> = [];
        return { calls, display: { update: (s: string, d: string) => calls.push([s, d]), done: () => {} } };
    }

    it('turns progress into a status and a detail line', () => {
        const { calls, display } = recorder();
        createLookupProgress(display).onProgress({ done: 2, total: 9, name: 'Portal', lookupsLeft: 4, msLeft: 6000 });
        assert.deepEqual(calls, [
            ['Steam store lookup in progress - less than a minute remaining', '[2/9] Portal'],
        ]);
    });

    it('shows a wait on the status line, keeps the detail, and restores the status on the next progress', () => {
        const { calls, display } = recorder();
        const handlers = createLookupProgress(display);
        handlers.onProgress({ done: 1, total: 3, name: 'A', lookupsLeft: 3, msLeft: 4500 });
        handlers.onWait(5, 'network error (offline)');
        handlers.onProgress({ done: 2, total: 3, name: 'B', lookupsLeft: 2, msLeft: 3000 });
        assert.deepEqual(calls[1], [
            'The Steam store is not answering (network error (offline)) - waiting 5 seconds before trying again',
            '[1/3] A',
        ]);
        assert.match(calls[2]![0], /^Steam store lookup in progress/);
        assert.equal(calls[2]![1], '[2/3] B');
    });
});
