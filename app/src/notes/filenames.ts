/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { GameData } from '../types.ts';

const MAX_LENGTH = 120;
// Windows treats these as devices even with an extension ("CON.md"), so the part before the
// first dot is what has to be checked.
const DEVICE_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function stripTrailing(name: string): string {
    return name.replace(/[. ]+$/, '');
}

export function sanitizeFileName(name: string): string {
    let result = name
        .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    result = stripTrailing(result);
    // Cut by code point so a surrogate pair is never split.
    result = stripTrailing(Array.from(result).slice(0, MAX_LENGTH).join('')).trim();
    const stem = result.split('.')[0] ?? '';
    if (DEVICE_NAME.test(stem.trim())) result = `_${result}`;
    return result;
}

function baseName(game: GameData): string {
    const sanitized = sanitizeFileName(game.name);
    if (sanitized !== '') return sanitized;
    return game.steamAppID > 0 ? `Steam app ${game.steamAppID}` : 'Unknown game';
}

/**
 * The name must not depend on input order for games that have an app ID, so a note keeps its name
 * (and the user's text in it) when the library grows or is re-sorted between scrapes.
 */
export function assignNoteNames(games: GameData[]): Map<GameData, string> {
    const groups = new Map<string, GameData[]>();
    for (const game of games) {
        const key = baseName(game).toLowerCase();
        const group = groups.get(key);
        if (group) group.push(game);
        else groups.set(key, [game]);
    }

    const tentative = new Map<GameData, string>();
    for (const group of groups.values()) {
        const withId = group
            .filter(g => g.steamAppID > 0)
            .sort((a, b) => a.steamAppID - b.steamAppID);
        const withoutId = group.filter(g => g.steamAppID <= 0);
        const [keeper, ...rest] = withId;
        for (const game of rest) tentative.set(game, `${baseName(game)} (${game.steamAppID})`);
        let counter = 1;
        if (keeper) {
            tentative.set(keeper, baseName(keeper));
            counter = 2;
        }
        for (const game of withoutId) {
            tentative.set(game, counter === 1 ? baseName(game) : `${baseName(game)} (${counter})`);
            counter += 1;
        }
    }

    // A game literally called "X (123)", or two entries with the same ID, can still collide.
    const used = new Set<string>();
    const result = new Map<GameData, string>();
    for (const game of games) {
        const wanted = tentative.get(game)!;
        let name = wanted;
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${wanted} (${n})`;
        used.add(name.toLowerCase());
        result.set(game, name);
    }
    return result;
}
