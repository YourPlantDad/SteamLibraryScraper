/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import readline from 'node:readline/promises';
import type { SteamId } from './types.ts';
import { UserFacingError } from './types.ts';
import { paths } from './paths.ts';
import { loadSettings, migrateLegacyTemplate, parseSteamId, saveSettings } from './settings.ts';
import { scrapeLibrary } from './scrape/scrape-library.ts';
import { findLatestScrape, readScrape, writeRawScrape, writeScrape } from './scrape/scrape-files.ts';
import { createStoreClient } from './notes/store-api.ts';
import { generateNotes } from './notes/generate-notes.ts';

const ACTIONS = ['scrape', 'notes', 'all'] as const;
type Action = (typeof ACTIONS)[number];

let rl: readline.Interface | undefined;
let lines: AsyncIterator<string> | undefined;

/**
 * Answers are read through the line iterator, not `question()`: the iterator queues lines that
 * arrive before they are asked for, so piped input works. When stdin ends (Ctrl+Z, closed pipe)
 * nobody is there to answer, so leave quietly.
 */
async function ask(prompt: string): Promise<string> {
    if (!rl || !lines) {
        rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        lines = rl[Symbol.asyncIterator]();
    }
    rl.setPrompt(prompt);
    rl.prompt();
    const next = await lines.next();
    if (next.done) process.exit(0);
    return next.value;
}

function report(error: unknown): void {
    if (error instanceof UserFacingError) {
        console.error(`\n${error.message}`);
    } else {
        console.error('\nUnexpected error:');
        console.error(error instanceof Error ? (error.stack ?? error.message) : error);
    }
}

async function scrapeAction(id: SteamId): Promise<void> {
    console.log('\nLaunching scraper...');
    const now = new Date();
    const games = await scrapeLibrary(id, {
        log: console.log,
        now,
        onRaw: (raw) => {
            // A diagnostic aid only: failing to write it must not fail the scrape.
            try {
                writeRawScrape(paths.lastRawScrape, raw, now);
            } catch {
                /* ignored on purpose */
            }
        },
    });
    const file = writeScrape(paths.scrapes, id.value, games, now);
    console.log('\nDone!');
    console.log(`Scraped ${games.length} games.`);
    console.log(`Saved to: ${file}`);
}

async function notesAction(id: SteamId): Promise<void> {
    const scrapeFile = findLatestScrape(paths.scrapes, id.value);
    if (scrapeFile === null) {
        throw new UserFacingError(
            `No scrape was found for Steam ID "${id.value}" in ${paths.scrapes}. Scrape your library first (menu option 1).`,
        );
    }
    console.log(`\nUsing scrape: ${scrapeFile}`);
    const games = readScrape(scrapeFile);

    const useUserTemplate = fs.existsSync(paths.userTemplate);
    const templateFile = useUserTemplate ? paths.userTemplate : paths.defaultTemplate;
    console.log(`Using ${useUserTemplate ? 'your own' : 'the default'} note template: ${templateFile}`);

    const store = createStoreClient({
        cacheDir: paths.storeCache,
        onWait: (seconds, reason) =>
            console.log(`The Steam store is not answering (${reason}). Waiting ${seconds} seconds before trying again...`),
    });
    const result = await generateNotes({
        games,
        templateSource: fs.readFileSync(templateFile, 'utf-8'),
        outputDir: paths.notes,
        store,
        log: console.log,
    });

    console.log(
        `\nDone! ${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged, ` +
            `${result.skipped} skipped (store not reachable), ${result.withoutStoreData} written without store data.`,
    );
    for (const problem of result.templateErrors) console.log(`Template problem: ${problem}`);
    console.log(`Notes are in: ${paths.notes}`);
}

async function runAction(action: Action, id: SteamId): Promise<void> {
    if (action === 'scrape' || action === 'all') await scrapeAction(id);
    // A failed scrape throws above, so notes are never generated from an older file by mistake.
    if (action === 'notes' || action === 'all') await notesAction(id);
}

function explainSteamId(): void {
    console.log('\nI need your Steam ID. Any of these works:');
    console.log('  - your custom ID: the text at the end of steamcommunity.com/id/YOUR_ID_HERE');
    console.log('  - the 17-digit number at the end of steamcommunity.com/profiles/76561198000000000');
    console.log('  - the whole profile address, copied from your browser');
}

async function askSteamId(): Promise<SteamId>;
async function askSteamId(optional: true): Promise<SteamId | null>;
async function askSteamId(optional = false): Promise<SteamId | null> {
    explainSteamId();
    for (;;) {
        const answer = await ask(optional ? 'Steam ID (leave empty to keep the current one): ' : 'Steam ID: ');
        if (optional && answer.trim() === '') return null;
        const id = parseSteamId(answer);
        if (id) return id;
        console.log('That does not look like a Steam ID. Please try again.');
    }
}

async function runMenu(initial: SteamId | null): Promise<void> {
    let id = initial;
    if (!id) {
        id = await askSteamId();
        saveSettings(paths.settings, { steamAccountID: id.value });
    }
    console.log(`\nSteam ID: ${id.value}`);

    for (;;) {
        console.log('\nWhat would you like to do?');
        console.log('1. Scrape my Steam library');
        console.log('2. Generate Markdown files from previous scrape');
        console.log('3. Scrape and create Markdown files');
        console.log('4. Change Steam ID');
        console.log('5. Exit');

        console.log('');
        const choice = (await ask('Enter choice (1-5): ')).trim();
        try {
            if (choice === '1') {
                await runAction('scrape', id);
            } else if (choice === '2') {
                await runAction('notes', id);
            } else if (choice === '3') {
                await runAction('all', id);
            } else if (choice === '4') {
                const changed = await askSteamId(true);
                if (changed) {
                    id = changed;
                    saveSettings(paths.settings, { steamAccountID: id.value });
                    console.log(`Steam ID changed to ${id.value}.`);
                } else {
                    console.log('Steam ID not changed.');
                }
            } else if (choice === '5') {
                console.log('Bye!');
                return;
            } else {
                console.log('Invalid choice.');
            }
        } catch (error) {
            report(error);
        }
    }
}

async function main(argv: string[]): Promise<number> {
    const [arg, ...extra] = argv;
    if (arg !== undefined && (extra.length > 0 || !ACTIONS.includes(arg as Action))) {
        console.error(`Unknown argument: ${argv.join(' ')}`);
        console.error(`Valid arguments are: ${ACTIONS.join(', ')}. Without an argument the menu opens.`);
        return 1;
    }

    console.log('========================================');
    console.log('     STEAM LIBRARY SCRAPER & EXPORT     ');
    console.log('========================================');
    console.log('Steam Library Scraper (GPLv3) - Copyright (C) 2025-2026 Allard van der Willik');
    console.log('This program comes with ABSOLUTELY NO WARRANTY.');

    try {
        const settings = loadSettings(paths.settings);
        if (migrateLegacyTemplate(paths.settings, paths.userTemplate)) {
            console.log(`\nYour note template now lives in its own file: ${paths.userTemplate}`);
        }
        const saved = typeof settings.steamAccountID === 'string' ? parseSteamId(settings.steamAccountID) : null;

        if (arg === undefined) {
            await runMenu(saved);
            return 0;
        }
        if (!saved) {
            throw new UserFacingError('No valid Steam ID is saved yet. Run the menu once (npm start) and enter it there.');
        }
        await runAction(arg as Action, saved);
        return 0;
    } catch (error) {
        report(error);
        return 1;
    } finally {
        rl?.close();
    }
}

process.exitCode = await main(process.argv.slice(2));
