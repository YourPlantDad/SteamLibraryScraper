/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { SteamStoreData } from './types.ts';

export interface CalendarDate {
    year: number;
    /** 1-12. */
    month: number;
    day: number;
}

const MONTHS: Record<string, number> = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
};

function isRealDay(year: number, month: number, day: number): boolean {
    // Callers only pass four-digit years; Date.UTC would map 0-99 to 1900-1999.
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function fromLocal(date: Date): CalendarDate {
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/**
 * Parses the date formats Steam shows on the games list and the store page. Returns null for
 * anything that is not a full day, rather than guessing.
 */
export function parseSteamDate(text: string, now: Date): CalendarDate | null {
    const cleaned = text.replace(/,/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (cleaned === 'today') return fromLocal(now);
    if (cleaned === 'yesterday') {
        return fromLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    }

    const tokens = cleaned.split(' ');
    if (tokens.length !== 2 && tokens.length !== 3) return null;
    const [first, second, third] = tokens as [string, string, string | undefined];

    let month = MONTHS[first];
    let dayText = second;
    if (month === undefined) {
        month = MONTHS[second];
        dayText = first;
    }
    if (month === undefined || !/^\d{1,2}$/.test(dayText)) return null;
    const day = Number(dayText);

    if (third !== undefined) {
        if (!/^\d{4}$/.test(third)) return null;
        const year = Number(third);
        return isRealDay(year, month, day) ? { year, month, day } : null;
    }

    const today = fromLocal(now);
    let year = today.year;
    const inFuture = month > today.month || (month === today.month && day > today.day);
    if (inFuture) year -= 1;
    // Feb 29 only exists in leap years; step back to the latest one.
    for (let i = 0; i < 8 && !isRealDay(year, month, day); i++) year -= 1;
    return isRealDay(year, month, day) ? { year, month, day } : null;
}

export function toIsoDate(date: CalendarDate): string {
    const y = String(date.year).padStart(4, '0');
    const m = String(date.month).padStart(2, '0');
    const d = String(date.day).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Local midnight, because Steam shows dates in the viewer's local time. */
export function toUnixSeconds(date: CalendarDate): number {
    return Math.floor(new Date(date.year, date.month - 1, date.day).getTime() / 1000);
}

/**
 * A store release date as the exports show it: ISO when Steam gave a full day, else Steam's own
 * text ("Coming soon", "Q3 2025").
 */
export function releaseDateText(storeData: SteamStoreData | null, now: Date): string {
    const text = storeData?.release_date?.date;
    if (!text) return '';
    if (/\b\d{4}\b/.test(text)) {
        const parsed = parseSteamDate(text, now);
        if (parsed) return toIsoDate(parsed);
    }
    return text;
}
