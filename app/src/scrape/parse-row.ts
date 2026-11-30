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

/** Everything read from the page, kept so a surprise in the parsing can be diagnosed later. */
export interface RawScrape {
    /** The "All Games" tab's text as read, or null when it could not be read. */
    listedCountText: string | null;
    rows: RawRow[];
}

/** A number as Steam may write it: digits with `.`, `,`, spaces or `'` between them. */
const NUMBER_TOKEN = "\\d(?:[\\d.,\\u00A0\\u202F' ]*\\d)?";
const PLAYTIME = new RegExp(`(${NUMBER_TOKEN})\\s*(hours?|hrs?|minutes?|mins?)\\b`, 'i');
const ACHIEVEMENTS = new RegExp(`(${NUMBER_TOKEN})\\s*/\\s*(${NUMBER_TOKEN})`);
const LISTED_COUNT = new RegExp(`\\((${NUMBER_TOKEN})\\)`);
const APP_ID = /\/app\/(\d+)/;

/**
 * Steam formats numbers by the account's region, not by the page language, so the decimal
 * separator may be a point or a comma. A lone separator followed by exactly three digits is read
 * as a thousands separator; that is safe because Steam shows at most one decimal for hours.
 */
export function parseLocalisedNumber(text: string): number | null {
    const s = text.replace(/[ \u00A0\u202F']/g, '');
    if (!/^[\d.,]+$/.test(s)) return null;
    const count = (char: string) => s.split(char).length - 1;
    const dots = count('.');
    const commas = count(',');
    let normalised: string;
    if (dots > 0 && commas > 0) {
        const decimal = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
        const group = decimal === '.' ? ',' : '.';
        if (count(decimal) !== 1) return null;
        normalised = s.split(group).join('').replace(decimal, '.');
    } else if (dots + commas > 1) {
        normalised = s.replace(/[.,]/g, '');
    } else if (dots + commas === 1) {
        const index = s.search(/[.,]/);
        const before = s.slice(0, index);
        const after = s.slice(index + 1);
        const isGroup = /^\d{3}$/.test(after) && /^\d{1,3}$/.test(before) && !/^0+$/.test(before);
        normalised = isGroup ? before + after : `${before}.${after}`;
    } else {
        normalised = s;
    }
    const value = Number(normalised);
    return Number.isFinite(value) ? value : null;
}

/** For counts, where every separator is a thousands separator. */
function parseWholeNumber(text: string | undefined): number {
    return Number((text ?? '').replace(/[.,\u00A0\u202F' ]/g, ''));
}

export function parsePlaytime(text: string | null): number | false {
    if (text === null) return false;
    const match = PLAYTIME.exec(text);
    if (!match) return false;
    const amount = parseLocalisedNumber(match[1] ?? '');
    if (amount === null) return false;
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
        unlocked: parseWholeNumber(match[1]),
        total: parseWholeNumber(match[2]),
    };
}

/** Steam's tab reads like "All Games (152)". Null when there is no parenthesised number. */
export function parseListedCount(text: string | null): number | null {
    const match = text === null ? null : LISTED_COUNT.exec(text);
    return match?.[1] ? parseWholeNumber(match[1]) : null;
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
