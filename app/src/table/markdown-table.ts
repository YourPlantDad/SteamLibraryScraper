/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import { toIsoDate } from '../steam-date.ts';
import type { LibraryRow } from './library-rows.ts';

/** A cell must stay on one line and must not end at an inner pipe. */
function cell(value: string): string {
    return value.replace(/\r\n|\r|\n/g, ' ').replace(/\|/g, '\\|');
}

function linkText(value: string): string {
    return cell(value).replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

export function toMarkdownTable(rows: LibraryRow[], info: { steamId: string; scrapedAt: Date }): string {
    const withDetails = rows[0]?.details != null;
    const played = rows.filter(row => row.playtimeHours > 0).length;
    const hours = Math.round(rows.reduce((sum, row) => sum + row.playtimeHours, 0) * 10) / 10;
    const day = toIsoDate({
        year: info.scrapedAt.getFullYear(),
        month: info.scrapedAt.getMonth() + 1,
        day: info.scrapedAt.getDate(),
    });

    const lines = [
        `# Steam library of ${info.steamId.replace(/\r\n|\r|\n/g, ' ')}`,
        '',
        `${rows.length} games, ${played} played, ${hours} hours in total. Scraped on ${day}.`,
        '',
        '| Game | Hours | Last played | Achievements | Completion |' + (withDetails ? ' Released | Genres | Developers |' : ''),
        '| --- | ---: | --- | ---: | ---: |' + (withDetails ? ' --- | --- | --- |' : ''),
    ];
    for (const row of rows) {
        const name = row.storeUrl === '' ? cell(row.name) : `[${linkText(row.name)}](${row.storeUrl})`;
        const cells = [
            name,
            String(row.playtimeHours),
            row.lastPlayed,
            row.achievementsTotal > 0 ? `${row.achievementsUnlocked}/${row.achievementsTotal}` : '',
            row.completionPercent === null ? '' : `${row.completionPercent}%`,
        ];
        if (row.details) {
            cells.push(
                cell(row.details.releaseDate),
                cell(row.details.genres.join('; ')),
                cell(row.details.developers.join('; ')),
            );
        }
        // An empty cell is "| |", not "|  |", as in the layout the owner asked for.
        lines.push('|' + cells.map(value => (value === '' ? ' |' : ` ${value} |`)).join(''));
    }
    return lines.join('\n') + '\n';
}
