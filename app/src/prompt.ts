/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import readline from 'node:readline/promises';
import { Writable } from 'node:stream';
import { isInteractive } from './screen.ts';

let rl: readline.Interface | undefined;
/** Only set for piped input. */
let lines: AsyncIterator<string> | undefined;
let finished = false;
let muted = true;

/**
 * Where readline writes the prompt and the echo of typed keys. It is silent unless a question is
 * pending: readline keeps reading the keyboard while an action runs, and its echo would otherwise
 * land in that action's output, with Enter pushing the cursor out from under the progress display.
 */
const promptOutput = new Writable({
    write(chunk, _encoding, callback) {
        // Written synchronously so prompts keep their place among the console.log lines around them.
        if (!muted) process.stdout.write(chunk);
        callback();
    },
});
// readline positions the cursor by the width of its output.
Object.defineProperty(promptOutput, 'columns', { get: () => process.stdout.columns });
Object.defineProperty(promptOutput, 'rows', { get: () => process.stdout.rows });

function open(): readline.Interface {
    if (rl) return rl;
    rl = readline.createInterface({
        input: process.stdin,
        output: promptOutput,
        terminal: isInteractive(),
        prompt: '',
    });
    // readline keeps the terminal in raw mode, so Ctrl+C arrives here and not as a signal.
    // Without this it would only pause the input and a long export could not be stopped.
    rl.on('SIGINT', () => process.exit(130));
    if (isInteractive()) {
        rl.on('close', () => {
            if (!finished) process.exit(0);
        });
    } else {
        lines = rl[Symbol.asyncIterator]();
    }
    return rl;
}

/**
 * Asks one question and resolves with the answer.
 *
 * Piped input is read through the line iterator, which queues lines that arrive before they are
 * asked for. At a keyboard the opposite is wanted: whatever was typed while an action was running
 * must not answer the next question, so `question()` is used and stray lines are dropped.
 * When stdin ends (Ctrl+Z, closed pipe) nobody is there to answer, so the process leaves quietly.
 */
export async function ask(prompt: string): Promise<string> {
    const input = open();
    // Characters typed but not entered while an action ran would otherwise prefill the answer.
    if (!lines) input.write(null, { ctrl: true, name: 'u' });
    muted = false;
    try {
        if (lines) {
            input.setPrompt(prompt);
            input.prompt();
            const next = await lines.next();
            if (next.done) process.exit(0);
            return next.value;
        }
        return await input.question(prompt);
    } finally {
        muted = true;
    }
}

/** Releases the keyboard so the process can end. */
export function closePrompt(): void {
    finished = true;
    rl?.close();
}
