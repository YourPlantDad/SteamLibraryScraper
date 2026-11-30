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
import {
    findLatestScrape,
    readScrape,
    scrapeTimestamp,
    writeRawScrape,
    writeScrape,
} from './scrape/scrape-files.ts';
import { createStoreClient, describeLookupCost } from './store-api.ts';
import { generateNotes } from './notes/generate-notes.ts';
import { exportLibrary } from './table/export-library.ts';
import type { LibraryFormat } from './table/export-library.ts';
import { parseArgs, USAGE } from './cli-args.ts';
import type { Action } from './cli-args.ts';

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

function newestScrape(id: SteamId): string {
    const scrapeFile = findLatestScrape(paths.scrapes, id.value);
    if (scrapeFile === null) {
        throw new UserFacingError(
            `No scrape was found for Steam ID "${id.value}" in ${paths.scrapes}. Scrape your library first (menu option 1).`,
        );
    }
    return scrapeFile;
}

function newStoreClient() {
    return createStoreClient({
        cacheDir: paths.storeCache,
        onWait: (seconds, reason) =>
            console.log(`The Steam store is not answering (${reason}). Waiting ${seconds} seconds before trying again...`),
    });
}

/** "YYYY-MM-DD HH:MM" in local time. */
function describeScrapeTime(file: string): string {
    const time = scrapeTimestamp(file);
    if (time === null) return 'an unknown date';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${time.getFullYear()}-${p(time.getMonth() + 1)}-${p(time.getDate())} ${p(time.getHours())}:${p(time.getMinutes())}`;
}

async function askYesNo(prompt: string): Promise<boolean> {
    for (;;) {
        const answer = (await ask(prompt)).trim().toLowerCase();
        if (answer === 'y' || answer === 'yes') return true;
        if (answer === 'n' || answer === 'no') return false;
        console.log('Please answer y or n.');
    }
}

/** `details` null means ask the user (menu); a boolean comes from the command line. */
async function exportAction(id: SteamId, format: LibraryFormat, details: boolean | null): Promise<void> {
    const scrapeFile = newestScrape(id);
    console.log(`\nUsing scrape: ${scrapeFile}`);
    const games = readScrape(scrapeFile);

    const store = newStoreClient();
    let withDetails = details;
    if (withDetails === null) {
        const cost = describeLookupCost(games, store);
        if (cost !== null) console.log(`\n${cost}`);
        withDetails = await askYesNo('Add details from the Steam store (release date, genres, developers)? (y/n): ');
    }

    const result = await exportLibrary({
        games,
        format,
        steamId: id.value,
        scrapedAt: scrapeTimestamp(scrapeFile) ?? fs.statSync(scrapeFile).mtime,
        outputDir: paths.library,
        ...(withDetails ? { store } : {}),
        log: console.log,
    });

    console.log(`\nDone! Exported ${result.games} games to: ${result.file}`);
    if (withDetails) console.log(`${result.withoutStoreData} of them have no store data.`);
}

async function notesAction(id: SteamId): Promise<void> {
    const scrapeFile = newestScrape(id);
    console.log(`\nUsing scrape: ${scrapeFile}`);
    const games = readScrape(scrapeFile);

    const useUserTemplate = fs.existsSync(paths.userTemplate);
    const templateFile = useUserTemplate ? paths.userTemplate : paths.defaultTemplate;
    console.log(`Using ${useUserTemplate ? 'your own' : 'the default'} note template: ${templateFile}`);

    const result = await generateNotes({
        games,
        templateSource: fs.readFileSync(templateFile, 'utf-8'),
        outputDir: paths.notes,
        store: newStoreClient(),
        log: console.log,
    });

    console.log(
        `\nDone! ${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged, ` +
            `${result.skipped} skipped (store not reachable), ${result.withoutStoreData} written without store data.`,
    );
    for (const problem of result.templateErrors) console.log(`Template problem: ${problem}`);
    console.log(`Notes are in: ${paths.notes}`);
}

async function runAction(action: Action, id: SteamId, details: boolean): Promise<void> {
    if (action === 'scrape') await scrapeAction(id);
    else if (action === 'csv') await exportAction(id, 'csv', details);
    else if (action === 'markdown') await exportAction(id, 'markdown', details);
    else await notesAction(id);
}

/** Returns after one export (or Back), so the caller goes back to the main menu either way. */
async function exportMenu(id: SteamId): Promise<void> {
    const scrapeFile = newestScrape(id);
    const count = readScrape(scrapeFile).length;
    for (;;) {
        console.log(`\nExporting the scrape of ${describeScrapeTime(scrapeFile)} (${count} games) as:`);
        console.log('1. One CSV file (opens in a spreadsheet)');
        console.log('2. One Markdown file (a table of all games)');
        console.log('3. One Markdown note per game (for Obsidian)');
        console.log('4. Back');
        console.log('');
        const choice = (await ask('Enter choice (1-4): ')).trim();
        if (choice === '1') return exportAction(id, 'csv', null);
        if (choice === '2') return exportAction(id, 'markdown', null);
        if (choice === '3') return notesAction(id);
        if (choice === '4') return;
        console.log('Invalid choice.');
    }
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
        console.log('2. Export my library (CSV, Markdown or notes)');
        console.log('3. Scrape, then export');
        console.log('4. Change Steam ID');
        console.log('5. Exit');

        console.log('');
        const choice = (await ask('Enter choice (1-5): ')).trim();
        try {
            if (choice === '1') {
                await scrapeAction(id);
            } else if (choice === '2') {
                await exportMenu(id);
            } else if (choice === '3') {
                // A failed scrape throws, so nothing is exported from an older file by mistake.
                await scrapeAction(id);
                await exportMenu(id);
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
    const args = parseArgs(argv);
    if (args.kind === 'invalid') {
        console.error(args.message);
        console.error(USAGE);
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

        if (args.kind === 'menu') {
            await runMenu(saved);
            return 0;
        }
        if (!saved) {
            throw new UserFacingError('No valid Steam ID is saved yet. Run the menu once (npm start) and enter it there.');
        }
        // A failing action throws, which stops the sequence.
        for (const action of args.actions) await runAction(action, saved, args.details);
        return 0;
    } catch (error) {
        report(error);
        return 1;
    } finally {
        rl?.close();
    }
}

process.exitCode = await main(process.argv.slice(2));
