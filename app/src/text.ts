/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
};

function decodeEntities(text: string): string {
    // One pass, so "&amp;lt;" becomes "&lt;" and not "<".
    return text.replace(
        /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z]+));/g,
        (whole: string, dec?: string, hex?: string, name?: string) => {
            if (name !== undefined) return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
            const code = dec !== undefined ? Number(dec) : parseInt(hex ?? '', 16);
            if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return whole;
            return String.fromCodePoint(code);
        },
    );
}

/**
 * Always a single line: the note template puts the result inside a Markdown callout, where a
 * newline would end the callout.
 */
export function htmlToPlainText(html: string): string {
    const withoutTags = html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '');
    return decodeEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function plural(count: number, unit: string): string {
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function formatDuration(ms: number): string {
    const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
    const totalSeconds = Math.ceil(safe / 1000);
    if (totalSeconds < 3600) {
        const minutes = Math.floor(totalSeconds / 60);
        return `${plural(minutes, 'minute')} and ${plural(totalSeconds % 60, 'second')}`;
    }
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${plural(hours, 'hour')} and ${plural(minutes, 'minute')}`;
}

/** What the user is told next to a progress line; whole minutes, and honest about the last one. */
export function formatTimeLeft(ms: number): string {
    if (!(ms >= 60_000)) return 'less than a minute left';
    const minutes = Math.round(ms / 60_000);
    return `about ${plural(minutes, 'minute')} left`;
}
