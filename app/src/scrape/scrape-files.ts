/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import type { GameData } from '../types.ts';
import { UserFacingError } from '../types.ts';
import type { RawScrape } from './parse-row.ts';

const TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{4}$/;

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

/** The name is documented and existing users have such files, so the format must not change. */
export function scrapeFileName(steamId: string, now: Date): string {
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
    return `SteamScrape_${steamId}_${date} ${time}.json`;
}

/** The strings as read from the page, for diagnosing parsing problems. Overwrites the previous one. */
export function writeRawScrape(file: string, raw: RawScrape, now: Date): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const content = { scrapedAt: now.toISOString(), listedCountText: raw.listedCountText, rows: raw.rows };
    fs.writeFileSync(file, JSON.stringify(content, null, 2), 'utf-8');
}

export function writeScrape(dir: string, steamId: string, games: GameData[], now: Date): string {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, scrapeFileName(steamId, now));
    fs.writeFileSync(file, JSON.stringify(games, null, 2), 'utf-8');
    return file;
}

/**
 * The newest scrape for this ID, judged by the timestamp in the name (file times change when a
 * file is copied). The ID may contain `_` and `-`, so the timestamp is matched from the end of the
 * name: what follows the `SteamScrape_<id>_` prefix must be exactly a timestamp, which also keeps
 * `bob` apart from `bob_2`.
 */
export function findLatestScrape(dir: string, steamId: string): string | null {
    if (!fs.existsSync(dir)) return null;
    const prefix = `SteamScrape_${steamId}_`;
    let best: string | null = null;
    for (const name of fs.readdirSync(dir)) {
        if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
        const stamp = name.slice(prefix.length, name.length - '.json'.length);
        if (!TIMESTAMP.test(stamp)) continue;
        if (best === null || stamp > best) best = stamp;
    }
    return best === null ? null : path.join(dir, `${prefix}${best}.json`);
}

export function readScrape(file: string): GameData[] {
    const bad = (why: string) => new UserFacingError(`The scrape file is not usable (${why}): ${file}`);
    let parsed: unknown;
    try {
        parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
        throw bad('it could not be read as JSON');
    }
    if (!Array.isArray(parsed)) throw bad('it should contain a list of games');
    for (const item of parsed) {
        const game = item as Record<string, unknown> | null;
        if (
            typeof game !== 'object' ||
            game === null ||
            typeof game.name !== 'string' ||
            typeof game.steamAppID !== 'number'
        ) {
            throw bad('every game needs a name and a steamAppID');
        }
    }
    return parsed as GameData[];
}
