/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import type { LibraryRow } from './library-rows.ts';

// Excel assumes the system code page for a CSV without a BOM and garbles the trademark signs and
// accents that are common in game names.
const BOM = '\uFEFF';

const BASIC_HEADER = [
    'Name',
    'App ID',
    'Playtime (hours)',
    'Last played',
    'Achievements unlocked',
    'Achievements total',
    'Completion (%)',
    'Store page',
];
const DETAIL_HEADER = ['Release date', 'Developers', 'Publishers', 'Genres', 'Metacritic'];

/** Text from Steam could start with a character a spreadsheet reads as a formula. */
function neutralise(text: string): string {
    return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function field(value: string): string {
    return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const text = (value: string): string => field(neutralise(value));
const number = (value: number | null): string => (value === null ? '' : String(value));
const list = (values: string[]): string => text(values.join('; '));

export function toCsv(rows: LibraryRow[]): string {
    const withDetails = rows[0]?.details != null;
    const lines = [(withDetails ? [...BASIC_HEADER, ...DETAIL_HEADER] : BASIC_HEADER).map(field).join(',')];
    for (const row of rows) {
        const cells = [
            text(row.name),
            number(row.steamAppID),
            number(row.playtimeHours),
            row.lastPlayed,
            number(row.achievementsUnlocked),
            number(row.achievementsTotal),
            number(row.completionPercent),
            row.storeUrl,
        ];
        if (withDetails) {
            const d = row.details;
            cells.push(
                text(d?.releaseDate ?? ''),
                list(d?.developers ?? []),
                list(d?.publishers ?? []),
                list(d?.genres ?? []),
                number(d?.metacritic ?? null),
            );
        }
        lines.push(cells.join(','));
    }
    return BOM + lines.map(line => `${line}\r\n`).join('');
}
