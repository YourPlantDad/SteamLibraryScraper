/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import type { SteamId } from './types.ts';
import { UserFacingError } from './types.ts';

export interface Settings {
    steamAccountID?: string;
    [key: string]: unknown;
}

const PROFILE_URL = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(id|profiles)\/([^/?#\s]+)/i;
const NUMERIC_ID = /^\d{17}$/;
const CUSTOM_ID = /^[A-Za-z0-9_-]{2,32}$/;

/**
 * Accepts what people actually paste: a custom ID, the 17-digit number, or the profile address.
 * A 16- or 18-digit number is not a Steam64 ID, but it does fit the custom-ID pattern, so it is
 * accepted as a custom ID rather than guessed at.
 */
export function parseSteamId(input: string): SteamId | null {
    const text = input.trim();
    const url = PROFILE_URL.exec(text);
    if (url) {
        const [, section, value] = url;
        if (value === undefined || section === undefined) return null;
        if (section.toLowerCase() === 'profiles') {
            return NUMERIC_ID.test(value) ? { kind: 'numeric', value } : null;
        }
        return parseBareId(value);
    }
    return parseBareId(text);
}

function parseBareId(text: string): SteamId | null {
    if (NUMERIC_ID.test(text)) return { kind: 'numeric', value: text };
    if (CUSTOM_ID.test(text)) return { kind: 'custom', value: text };
    return null;
}

/** `l=english` matters: the scraper matches English labels on the page. */
export function profileGamesUrl(id: SteamId): string {
    const section = id.kind === 'numeric' ? 'profiles' : 'id';
    return `https://steamcommunity.com/${section}/${id.value}/games/?tab=all&l=english`;
}

export function loadSettings(file: string): Settings {
    if (!fs.existsSync(file)) return {};
    const fixHint = `Fix the file, or delete it to start over (you will be asked for your Steam ID again).`;
    let parsed: unknown;
    try {
        parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
        throw new UserFacingError(`The settings file could not be read as JSON: ${file}\n${fixHint}`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new UserFacingError(`The settings file does not contain a JSON object: ${file}\n${fixHint}`);
    }
    return parsed as Settings;
}

/** Merges `patch` over what is on disk, so settings this version does not know about survive. */
export function saveSettings(file: string, patch: Settings): Settings {
    const merged: Settings = { ...loadSettings(file), ...patch };
    for (const key of Object.keys(merged)) {
        if (merged[key] === undefined) delete merged[key];
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(merged, null, 2), 'utf-8');
    return merged;
}

/**
 * Earlier versions kept the note template inside the settings file. Moves it to its own file.
 * Returns true only when the template file was written.
 */
export function migrateLegacyTemplate(settingsFile: string, templateFile: string): boolean {
    const template = loadSettings(settingsFile).markdownTemplate;
    if (typeof template !== 'string' || template.length === 0) return false;
    let written = false;
    if (!fs.existsSync(templateFile)) {
        fs.mkdirSync(path.dirname(templateFile), { recursive: true });
        fs.writeFileSync(templateFile, template, 'utf-8');
        written = true;
    }
    saveSettings(settingsFile, { markdownTemplate: undefined });
    return written;
}
