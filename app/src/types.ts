/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

/**
 * One game as written to a scrape file. This is the tool's published JSON format (see the README),
 * so changing a field name or type is a breaking change for anyone reading those files.
 */
export interface GameData {
    name: string;
    /** 0 when the row had no recognisable app link. */
    steamAppID: number;
    /** Hours, rounded to two decimals. `false` when the game was never played. */
    playtime: number | false;
    /** Unix time in seconds, at local midnight of the day last played. `false` when never played. */
    lastPlayed: number | false;
    myAchievements: number;
    totalAchievements: number;
}

/** How a Steam profile is addressed: steamcommunity.com/id/<custom> or /profiles/<17 digits>. */
export interface SteamId {
    kind: 'custom' | 'numeric';
    value: string;
}

/**
 * The part of a Steam store `appdetails` response the tool itself relies on. The full response is
 * kept, so templates can read any other field through `storeData`.
 */
export interface SteamStoreData {
    name?: string;
    steam_appid?: number;
    header_image?: string;
    short_description?: string;
    developers?: string[];
    publishers?: string[];
    release_date?: { coming_soon: boolean; date: string };
    metacritic?: { score: number; url?: string };
    categories?: { id: number; description: string }[];
    genres?: { id: string; description: string }[];
    controller_support?: string;
    [key: string]: unknown;
}

/** An error whose message is written for the person using the tool, not for a developer. */
export class UserFacingError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'UserFacingError';
    }
}
