/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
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
import { createStoreClient, lookupCost } from './store-api.ts';
import type { LookupProgress } from './store-api.ts';
import {
    clearScreen,
    createLookupProgress,
    createProgressDisplay,
    detailsOffer,
    isInteractive,
    lookupIntroLine,
} from './screen.ts';
import type { LookupProgressHandlers } from './screen.ts';
import { generateNotes } from './notes/generate-notes.ts';
import { exportLibrary } from './table/export-library.ts';
import type { LibraryFormat } from './table/export-library.ts';
import { ask, closePrompt } from './prompt.ts';
import { parseArgs, USAGE } from './cli-args.ts';
import type { Action } from './cli-args.ts';

/** True while the interactive menu runs; command-line actions stay quiet and never clear or pause. */
let menuMode = false;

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

/** Set while the live status block is on screen, so a store wait updates it instead of printing a line. */
let activeProgress: LookupProgressHandlers | undefined;

function newStoreClient() {
    return createStoreClient({
        cacheDir: paths.storeCache,
        onWait: (seconds, reason) => {
            if (activeProgress) activeProgress.onWait(seconds, reason);
            else console.log(`The Steam store is not answering (${reason}). Waiting ${seconds} seconds before trying again...`);
        },
    });
}

/**
 * Runs an export that looks games up in the store. In the menu on a real terminal it shows a live
 * status block; everywhere else `run` gets no callback and the export logs as it always did.
 */
async function withLookupDisplay<T>(
    intro: string,
    lookupsNeeded: boolean,
    run: (onProgress?: (progress: LookupProgress) => void) => Promise<T>,
): Promise<T> {
    if (!menuMode || !isInteractive()) return run();
    // A fresh screen, so the question and answer above do not sit between the header and the status.
    clearScreen();
    console.log(SHORT_HEADER.join('\n'));
    console.log('');
    console.log(intro);
    console.log('');
    // Without lookups the export is over in a moment and there is nothing to wait for.
    if (lookupsNeeded) {
        console.log('You can leave this window open and do something else. Ctrl+C stops it; what was looked up so far stays cached.');
        console.log('');
    }
    const display = createProgressDisplay();
    const handlers = createLookupProgress(display);
    activeProgress = handlers;
    try {
        return await run(handlers.onProgress);
    } finally {
        activeProgress = undefined;
        // Before the caller prints a result or an error, so those take the block's place.
        display.done();
    }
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
    // The submenu header already names the scrape.
    if (!menuMode) console.log(`\nUsing scrape: ${scrapeFile}`);
    const games = readScrape(scrapeFile);

    const store = newStoreClient();
    let withDetails = details;
    if (withDetails === null) {
        console.log('');
        const offer = detailsOffer(games.length, lookupCost(games, store));
        for (const line of offer.lines) console.log(line);
        console.log('');
        withDetails = await askYesNo(offer.question);
    }

    const scrapedAt = scrapeTimestamp(scrapeFile) ?? fs.statSync(scrapeFile).mtime;
    const exportWith = (onProgress?: (progress: LookupProgress) => void) =>
        exportLibrary({
            games,
            format,
            steamId: id.value,
            scrapedAt,
            outputDir: paths.library,
            ...(withDetails ? { store } : {}),
            ...(onProgress ? { onProgress } : {}),
            log: console.log,
        });
    const result = await (withDetails
        ? withLookupDisplay(lookupIntroLine(format, games.length), lookupCost(games, store) !== null, exportWith)
        : exportWith());

    console.log(`\nDone! Exported ${result.games} games to: ${result.file}`);
    if (withDetails) console.log(`${result.withoutStoreData} of them have no store data.`);
}

async function notesAction(id: SteamId): Promise<void> {
    const scrapeFile = newestScrape(id);
    if (!menuMode) console.log(`\nUsing scrape: ${scrapeFile}`);
    const games = readScrape(scrapeFile);

    const useUserTemplate = fs.existsSync(paths.userTemplate);
    const templateFile = useUserTemplate ? paths.userTemplate : paths.defaultTemplate;
    console.log(`Using ${useUserTemplate ? 'your own' : 'the default'} note template: ${templateFile}`);

    const templateSource = fs.readFileSync(templateFile, 'utf-8');
    const store = newStoreClient();
    const result = await withLookupDisplay(lookupIntroLine('notes', games.length), lookupCost(games, store) !== null, onProgress =>
        generateNotes({
            games,
            templateSource,
            outputDir: paths.notes,
            store,
            ...(onProgress ? { onProgress } : {}),
            log: console.log,
        }),
    );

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

const SHORT_HEADER = [
    '========================================',
    '     STEAM LIBRARY SCRAPER & EXPORT     ',
    '========================================',
];

/** A menu choice, asked again until it is one of `valid`. Never clears the screen. */
async function askChoice(prompt: string, valid: string[]): Promise<string> {
    for (;;) {
        const choice = (await ask(prompt)).trim();
        if (valid.includes(choice)) return choice;
        console.log('Invalid choice.');
    }
}

/** Leaves the output of an action readable: the next menu clears the screen. */
async function pause(next = 'go back to the menu'): Promise<void> {
    if (!isInteractive()) return;
    console.log('');
    await ask(`Press Enter to ${next}...`);
}

/** Resolves true when an export ran, false for Back. Throws when there is no scrape to export. */
async function exportMenu(id: SteamId): Promise<boolean> {
    const scrapeFile = newestScrape(id);
    const count = readScrape(scrapeFile).length;
    clearScreen();
    console.log(SHORT_HEADER.join('\n'));
    console.log(`\nExporting the scrape of ${describeScrapeTime(scrapeFile)} (${count} games) as:`);
    console.log('1. One CSV file (opens in a spreadsheet)');
    console.log('2. One Markdown file (a table of all games)');
    console.log('3. One Markdown note per game (for Obsidian)');
    console.log('4. Back');
    console.log('');
    const choice = await askChoice('Enter choice (1-4): ', ['1', '2', '3', '4']);
    if (choice === '4') return false;
    if (choice === '3') await notesAction(id);
    else await exportAction(id, choice === '1' ? 'csv' : 'markdown', null);
    return true;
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
    menuMode = true;
    let id = initial;
    if (!id) {
        id = await askSteamId();
        saveSettings(paths.settings, { steamAccountID: id.value });
    }

    // The first menu sits under the banner with the licence notice; later ones start a fresh screen.
    let firstMenu = true;
    for (;;) {
        if (!firstMenu) {
            clearScreen();
            console.log(SHORT_HEADER.join('\n'));
        }
        firstMenu = false;
        console.log(`\nSteam ID: ${id.value}`);
        console.log('\nWhat would you like to do?');
        console.log('1. Scrape my Steam library');
        console.log('2. Export my library (CSV, Markdown or notes)');
        console.log('3. Scrape, then export');
        console.log('4. Change Steam ID');
        console.log('5. Exit');
        console.log('');
        const choice = await askChoice('Enter choice (1-5): ', ['1', '2', '3', '4', '5']);
        if (choice === '5') {
            console.log('Bye!');
            return;
        }
        try {
            if (choice === '1') {
                await scrapeAction(id);
            } else if (choice === '2') {
                if (!(await exportMenu(id))) continue;
            } else if (choice === '3') {
                // A failed scrape throws, so nothing is exported from an older file by mistake.
                await scrapeAction(id);
                await pause('choose an export format');
                if (!(await exportMenu(id))) continue;
            } else {
                const changed = await askSteamId(true);
                if (changed) {
                    id = changed;
                    saveSettings(paths.settings, { steamAccountID: id.value });
                    console.log(`Steam ID changed to ${id.value}.`);
                } else {
                    console.log('Steam ID not changed.');
                }
            }
        } catch (error) {
            report(error);
        }
        await pause();
    }
}

async function main(argv: string[]): Promise<number> {
    const args = parseArgs(argv);
    if (args.kind === 'invalid') {
        console.error(args.message);
        console.error(USAGE);
        return 1;
    }

    if (args.kind === 'menu') clearScreen();
    console.log(SHORT_HEADER.join('\n'));
    console.log('Steam Library Scraper (GPLv3) - Copyright (C) 2025-2026 Allard van der Willik');
    console.log('This program comes with ABSOLUTELY NO WARRANTY.');

    try {
        const settings = loadSettings(paths.settings);
        if (migrateLegacyTemplate(paths.settings, paths.userTemplate)) {
            console.log(`\nYour note template now lives in its own file: ${paths.userTemplate}`);
            if (args.kind === 'menu') await pause();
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
        closePrompt();
    }
}

process.exitCode = await main(process.argv.slice(2));
