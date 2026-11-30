/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import { clearLine, cursorTo, moveCursor } from 'node:readline';
import type { LookupProgress } from './store-api.ts';
import { formatDuration } from './text.ts';

/**
 * Clearing and pausing only make sense for a person at a terminal. With piped input or redirected
 * output they would put escape codes in a file or wait for a key nobody will press.
 */
export function isInteractive(): boolean {
    return process.stdin.isTTY === true && process.stdout.isTTY === true;
}

export function clearScreen(): void {
    if (isInteractive()) console.clear();
}

export interface ProgressDisplay {
    /** Draws or redraws the two lines in place. */
    update(status: string, detail: string): void;
    /** Removes the two lines, leaving the cursor where the block started. */
    done(): void;
}

const BLOCK_LINES = 2;
const DEFAULT_WIDTH = 79;

/**
 * A line that wraps would occupy two rows and the cursor arithmetic would drift, so every line is
 * cut to one row. Control characters become spaces for the same reason: a game name with a
 * newline in it must not add a row. Counted in code points, not terminal cells, so wide
 * (East Asian) characters can still wrap.
 */
function fit(text: string, width: number): string {
    const chars = [...text.replace(/[\x00-\x1f\x7f]/g, ' ')];
    if (chars.length <= width) return chars.join('');
    return chars.slice(0, Math.max(0, width - 1)).join('') + '…';
}

export function createProgressDisplay(stream: NodeJS.WriteStream = process.stdout): ProgressDisplay {
    let drawn = false;

    return {
        update(status, detail) {
            // One column short of the terminal width: writing into the last column wraps on some terminals.
            const width = Math.max(1, (stream.columns ?? DEFAULT_WIDTH + 1) - 1);
            if (drawn) {
                moveCursor(stream, 0, -BLOCK_LINES);
                cursorTo(stream, 0);
            }
            for (const line of [status, detail]) {
                clearLine(stream, 0);
                stream.write(`${fit(line, width)}\n`);
            }
            drawn = true;
        },

        done() {
            if (!drawn) return;
            drawn = false;
            moveCursor(stream, 0, -BLOCK_LINES);
            cursorTo(stream, 0);
            clearLine(stream, 0);
            moveCursor(stream, 0, 1);
            clearLine(stream, 0);
            moveCursor(stream, 0, -1);
            cursorTo(stream, 0);
        },
    };
}

/**
 * What is printed before the question whether to add store details: first what the details are,
 * then how much of the lookup is already remembered, so the question needs no prior knowledge.
 * `cost` is null when every game is remembered.
 */
export function detailsOfferLines(total: number, cost: { uncached: number; duration: string } | null): string[] {
    const intro = "The file can also list each game's release date, genres and developers, taken from the Steam store.";
    if (cost === null) return [intro, `All ${total} games are remembered from an earlier export, so this takes a moment.`];
    if (cost.uncached === total) {
        return [
            intro,
            `Each game has to be looked up there once, which takes about ${cost.duration} for your ${total} games. ` +
                'After that they are remembered for 30 days.',
        ];
    }
    const other = cost.uncached === 1 ? 'The other one has' : `The other ${cost.uncached} have`;
    return [
        intro,
        `${total - cost.uncached} of your ${total} games are remembered from an earlier export. ` +
            `${other} to be looked up, which takes about ${cost.duration}.`,
    ];
}

/** The line that says what a lookup run is making, shown under the header of its fresh screen. */
export function lookupIntroLine(kind: 'csv' | 'markdown' | 'notes', total: number): string {
    if (kind === 'notes') return `Writing one note per game for ${total} games, with details from the Steam store.`;
    return `Exporting ${total} games to a ${kind === 'csv' ? 'CSV' : 'Markdown'} file, with details from the Steam store.`;
}

/** The first of the two lines while lookups run. */
export function lookupStatusLine(lookupsLeft: number, msLeft: number): string {
    if (lookupsLeft === 0) return 'Steam store details are saved from an earlier export';
    const left = msLeft < 60_000 ? 'less than a minute' : `about ${formatDuration(msLeft)}`;
    return `Steam store lookup in progress - ${left} remaining`;
}

/** The first of the two lines while the store client waits before a retry. */
export function waitStatusLine(seconds: number, reason: string): string {
    return `The Steam store is not answering (${reason}) - waiting ${seconds} seconds before trying again`;
}

export function progressDetailLine(progress: Pick<LookupProgress, 'done' | 'total' | 'name'>): string {
    return `[${progress.done}/${progress.total}] ${progress.name}`;
}

export interface LookupProgressHandlers {
    onProgress(progress: LookupProgress): void;
    onWait(seconds: number, reason: string): void;
}

/**
 * The callbacks that tie an export's progress and the store client's waits to one display, so
 * `main.ts` and the manual demo show the same thing. A wait replaces the status line only; the
 * next progress call restores the normal status.
 */
export function createLookupProgress(display: ProgressDisplay): LookupProgressHandlers {
    let detail = '';
    return {
        onProgress(progress) {
            detail = progressDetailLine(progress);
            display.update(lookupStatusLine(progress.lookupsLeft, progress.msLeft), detail);
        },
        onWait(seconds, reason) {
            display.update(waitStatusLine(seconds, reason), detail);
        },
    };
}
