/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { GameData, SteamStoreData } from '../types.ts';
import { releaseDateText } from '../steam-date.ts';
import { toIsoDate } from '../steam-date.ts';

/** One game as a flat record, the shared input of every single-file export. */
export interface LibraryRow {
    name: string;
    steamAppID: number;
    /** 0 when never played. */
    playtimeHours: number;
    /** Local date "YYYY-MM-DD", "" when never played. */
    lastPlayed: string;
    achievementsUnlocked: number;
    achievementsTotal: number;
    /** Floor of unlocked/total*100; null for a game without achievements. */
    completionPercent: number | null;
    /** "" when the app ID is 0 (the row had no app link). */
    storeUrl: string;
    /** null when the export was made without store details. */
    details: {
        releaseDate: string;
        developers: string[];
        publishers: string[];
        genres: string[];
        metacritic: number | null;
    } | null;
}

function localDate(unixSeconds: number): string {
    const date = new Date(unixSeconds * 1000);
    return toIsoDate({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });
}

function detailsOf(storeData: SteamStoreData | null, now: Date): NonNullable<LibraryRow['details']> {
    return {
        releaseDate: releaseDateText(storeData, now),
        developers: storeData?.developers ?? [],
        publishers: storeData?.publishers ?? [],
        genres: (storeData?.genres ?? []).map(genre => genre.description),
        metacritic: storeData?.metacritic?.score ?? null,
    };
}

/**
 * Sorted by playtime, then name, so the output does not depend on the order Steam listed the games
 * in. `storeData` null means no details were asked for; a map entry of null means the game has no
 * store data, which still yields (empty) details so that all rows have the same shape.
 */
export function buildLibraryRows(
    games: GameData[],
    storeData: Map<GameData, SteamStoreData | null> | null,
    now: Date,
): LibraryRow[] {
    const rows = games.map((game): LibraryRow => ({
        name: game.name,
        steamAppID: game.steamAppID,
        playtimeHours: game.playtime === false ? 0 : game.playtime,
        lastPlayed: game.lastPlayed === false ? '' : localDate(game.lastPlayed),
        achievementsUnlocked: game.myAchievements,
        achievementsTotal: game.totalAchievements,
        completionPercent:
            game.totalAchievements > 0 ? Math.floor((game.myAchievements / game.totalAchievements) * 100) : null,
        storeUrl: game.steamAppID > 0 ? `https://store.steampowered.com/app/${game.steamAppID}` : '',
        details: storeData === null ? null : detailsOf(storeData.get(game) ?? null, now),
    }));
    return rows.sort(
        (a, b) =>
            b.playtimeHours - a.playtimeHours || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
}
