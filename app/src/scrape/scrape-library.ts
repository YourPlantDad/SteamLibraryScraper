/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import { chromium } from 'playwright';
import type { Browser, Locator, Page } from 'playwright';
import type { GameData, SteamId } from '../types.ts';
import { UserFacingError } from '../types.ts';
import { profileGamesUrl } from '../settings.ts';
import { parseListedCount, parseRows } from './parse-row.ts';
import type { RawRow, RawScrape } from './parse-row.ts';

export interface ScrapeOptions {
    log: (line: string) => void;
    /** How long to wait for the user to log in. Default 5 minutes. */
    loginTimeoutMs?: number;
    now?: Date;
    /** Called once with the raw strings read from the page, before the result is judged. */
    onRaw?: (raw: RawScrape) => void;
}

export interface ExtractOptions {
    log: (line: string) => void;
    now?: Date;
    /** Pause after each scroll so lazily loaded rows can arrive. Default 1000. */
    scrollPauseMs?: number;
}

const DEFAULT_LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_SCROLL_ROUNDS = 300;
const STABLE_ROUNDS_TO_STOP = 4;

const CLOSED_PATTERN = /(target|page|context|browser)[^\n]*has been closed|(target|page|context|browser) closed/i;

export async function scrapeLibrary(id: SteamId, options: ScrapeOptions): Promise<GameData[]> {
    const { log } = options;
    const loginTimeoutMs = options.loginTimeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
    const now = options.now ?? new Date();
    const minutes = Math.round(loginTimeoutMs / 60000);

    let browser: Browser | undefined;
    try {
        // Certificate errors are deliberately not ignored: the user types credentials on this page.
        browser = await chromium.launch({ headless: false });
        const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
        await context.addCookies([
            { name: 'Steam_Language', value: 'english', domain: 'steamcommunity.com', path: '/' },
        ]);
        const page = await context.newPage();

        log('Opening Steam in a browser window...');
        await page.goto(profileGamesUrl(id));

        const allGamesTab = page.getByText('All Games').first();
        log(`Please log in in the browser window. Scan the QR code with the Steam mobile app.`);
        log(`Waiting up to ${minutes} minutes for your games list to appear...`);
        try {
            await allGamesTab.waitFor({ state: 'visible', timeout: loginTimeoutMs });
        } catch (error) {
            if (error instanceof Error && error.name === 'TimeoutError') {
                throw new UserFacingError(
                    `Login was not detected within ${minutes} minutes. You have ${minutes} minutes to scan the QR code in the browser window. Nothing is wrong: just try again.`,
                );
            }
            throw error;
        }
        log('Login detected. Reading your games list...');

        const listedCountText = await readListedText(allGamesTab);
        const listedCount = parseListedCount(listedCountText);
        const { games, rows } = await extractGames(page, { log, now });
        // Before the zero-games check: the raw strings matter most when the result is suspicious.
        options.onRaw?.({ listedCountText, rows });
        if (games.length === 0) {
            throw new UserFacingError(
                'No games were found. The usual causes are a private profile that you are not logged in to as its owner, or a wrong Steam ID.',
            );
        }
        if (listedCount !== null && listedCount > games.length) {
            log(
                `Warning: Steam lists ${listedCount} games but only ${games.length} were read. Scraping again usually fixes this.`,
            );
        }
        return games;
    } catch (error) {
        throw translateError(error);
    } finally {
        await browser?.close().catch(() => {});
    }
}

/** Best effort: the tab reads like "All Games (152)". A failure here must never affect the scrape. */
async function readListedText(tab: Locator): Promise<string | null> {
    try {
        return await tab.textContent({ timeout: 5000 });
    } catch {
        return null;
    }
}

function translateError(error: unknown): unknown {
    if (error instanceof UserFacingError || !(error instanceof Error)) return error;
    if (/Executable doesn't exist/i.test(error.message)) {
        return new UserFacingError(
            `The browser this tool needs is not installed. Run setup.bat again, or run "npx playwright install chromium" in the app folder.`,
        );
    }
    if (CLOSED_PATTERN.test(error.message)) {
        return new UserFacingError('The browser window was closed before the scrape finished. Please try again and leave it open.');
    }
    return error;
}

export async function extractGames(
    page: Page,
    options: ExtractOptions,
): Promise<{ games: GameData[]; rows: RawRow[] }> {
    const { log } = options;
    const now = options.now ?? new Date();
    const pauseMs = options.scrollPauseMs ?? 1000;

    const rows = page.locator('div[role="button"]').filter({ has: page.locator('img') });

    // The list can render a few seconds after the tab appears; counting zero rows too early would end the loop.
    await rows.first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});

    log('Scrolling to load all games...');
    let previous = -1;
    let stableRounds = 0;
    for (let round = 1; round <= MAX_SCROLL_ROUNDS; round++) {
        const count = await rows.count();
        stableRounds = count === previous ? stableRounds + 1 : 0;
        if (stableRounds >= STABLE_ROUNDS_TO_STOP) break;
        if (count !== previous && round % 5 === 1) log(`  ${count} rows loaded so far...`);
        previous = count;
        // Which of the two Steam's layout responds to is not known, so do both.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.keyboard.press('End');
        await page.waitForTimeout(pauseMs);
    }

    const raw = await rows.evaluateAll(collectRows);
    const games = parseRows(raw, now);
    log(`Found ${games.length} games.`);
    return { games, rows: raw };
}

/**
 * Runs inside the page and only copies raw strings out of the DOM. Playwright serialises it with
 * toString(), so it must not reference anything outside its own body.
 */
export function collectRows(rowElements: HTMLElement[]): RawRow[] {
    return rowElements.map((row: HTMLElement) => {
        const textNextTo = (label: string): string | null => {
            const all = Array.from(row.querySelectorAll('*'));
            const labelElement = all.find((element) => element.textContent?.trim() === label);
            const parent = labelElement?.parentElement;
            if (!parent) return null;
            return parent.innerText.replace(label, '').trim();
        };

        let name: string | null = null;
        const image = row.querySelector('img');
        if (image && image.alt) {
            name = image.alt;
        } else {
            const firstLink = row.querySelector('a');
            if (firstLink && firstLink.innerText) name = firstLink.innerText;
        }

        const appLink = Array.from(row.querySelectorAll('a')).find((link) => link.href.includes('/app/'));

        return {
            name,
            appHref: appLink ? appLink.href : null,
            played: textNextTo('TOTAL PLAYED'),
            lastPlayed: textNextTo('LAST PLAYED'),
            achievements: textNextTo('ACHIEVEMENTS'),
        };
    });
}
