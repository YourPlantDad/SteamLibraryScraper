/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { GameData, SteamStoreData } from '../types.ts';
import { parseSteamDate, toIsoDate } from '../steam-date.ts';
import { formatDuration, htmlToPlainText } from './text.ts';

/** The variables a note template can use. Renaming one breaks users' own templates. */
export interface NoteContext {
    game: GameData;
    storeData: SteamStoreData | null;
    noteName: string;
    playtime: number;
    completionRate: number;
    releaseDateStr: string;
    isReleased: boolean;
    steamFeatures: string[];
    summary: string;
    formatDuration: (ms: number) => string;
    toWikiLink: (value: string) => string;
}

function releaseDateText(storeData: SteamStoreData | null, now: Date): string {
    const text = storeData?.release_date?.date;
    if (!text) return '';
    if (/\b\d{4}\b/.test(text)) {
        const parsed = parseSteamDate(text, now);
        if (parsed) return toIsoDate(parsed);
    }
    return text;
}

export function buildNoteContext(
    game: GameData,
    storeData: SteamStoreData | null,
    noteName: string,
    now: Date,
): NoteContext {
    const steamFeatures = (storeData?.categories ?? []).map(category => category.description);
    if (storeData?.controller_support === 'full') steamFeatures.push('Full Controller Support');

    return {
        game,
        storeData,
        noteName,
        playtime: game.playtime === false ? 0 : game.playtime,
        completionRate:
            game.totalAchievements > 0
                ? Math.floor((game.myAchievements / game.totalAchievements) * 100)
                : 0,
        releaseDateStr: releaseDateText(storeData, now),
        isReleased: storeData?.release_date ? !storeData.release_date.coming_soon : false,
        steamFeatures,
        summary: storeData?.short_description ? htmlToPlainText(storeData.short_description) : '',
        formatDuration,
        toWikiLink: (value: string) => `  - "[[${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}]]"`,
    };
}
