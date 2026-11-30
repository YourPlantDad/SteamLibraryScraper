/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { GameData } from '../types.ts';
import { parseSteamDate, toUnixSeconds } from '../steam-date.ts';

/** The strings copied out of one row of the page, before any interpretation. */
export interface RawRow {
    /** The row image's alt text, else the first link's text. */
    name: string | null;
    /** href of the first link containing "/app/". */
    appHref: string | null;
    /** Text next to the "TOTAL PLAYED" label, label removed. */
    played: string | null;
    /** Text next to "LAST PLAYED", label removed. */
    lastPlayed: string | null;
    /** Text next to "ACHIEVEMENTS", label removed. */
    achievements: string | null;
}

const PLAYTIME = /(\d[\d,]*(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b/i;
const ACHIEVEMENTS = /(\d[\d,]*)\s*\/\s*(\d[\d,]*)/;
const APP_ID = /\/app\/(\d+)/;

export function parsePlaytime(text: string | null): number | false {
    if (text === null) return false;
    const match = PLAYTIME.exec(text);
    if (!match) return false;
    const amount = Number(match[1]?.replace(/,/g, ''));
    const unit = (match[2] ?? '').toLowerCase();
    const hours = unit.startsWith('m') ? amount / 60 : amount;
    const rounded = Math.round(hours * 100) / 100;
    return Number.isFinite(rounded) && rounded > 0 ? rounded : false;
}

export function parseLastPlayed(text: string | null, now: Date): number | false {
    if (text === null) return false;
    const date = parseSteamDate(text.trim(), now);
    if (date === null) return false;
    const seconds = toUnixSeconds(date);
    return Number.isFinite(seconds) ? seconds : false;
}

export function parseAchievements(text: string | null): { unlocked: number; total: number } {
    const match = text === null ? null : ACHIEVEMENTS.exec(text);
    if (!match) return { unlocked: 0, total: 0 };
    return {
        unlocked: Number(match[1]?.replace(/,/g, '')),
        total: Number(match[2]?.replace(/,/g, '')),
    };
}

/** Steam's tab reads like "All Games (152)". Null when there is no parenthesised number. */
export function parseListedCount(text: string | null): number | null {
    const match = text === null ? null : /\((\d[\d,]*)\)/.exec(text);
    return match?.[1] ? Number(match[1].replace(/,/g, '')) : null;
}

export function parseAppId(href: string | null): number {
    if (href === null) return 0;
    const match = APP_ID.exec(href);
    return match?.[1] ? Number(match[1]) : 0;
}

export function parseRows(rows: RawRow[], now: Date): GameData[] {
    const games: GameData[] = [];
    const seen = new Set<number>();
    for (const row of rows) {
        const steamAppID = parseAppId(row.appHref);
        // Other buttons on the page also contain an image; a game row has an app link or stats.
        if (steamAppID === 0 && row.played === null && row.lastPlayed === null && row.achievements === null) {
            continue;
        }
        if (steamAppID !== 0) {
            if (seen.has(steamAppID)) continue;
            seen.add(steamAppID);
        }
        const achievements = parseAchievements(row.achievements);
        games.push({
            name: row.name?.trim() || 'Unknown game',
            steamAppID,
            playtime: parsePlaytime(row.played),
            lastPlayed: parseLastPlayed(row.lastPlayed, now),
            myAchievements: achievements.unlocked,
            totalAchievements: achievements.total,
        });
    }
    return games;
}
