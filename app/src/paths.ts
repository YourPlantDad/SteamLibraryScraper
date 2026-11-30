/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import path from 'node:path';

const APP_DIR = path.resolve(import.meta.dirname, '..');
/** The folder that holds setup.bat. Everything the user owns lives here, outside app/. */
const ROOT_DIR = path.resolve(APP_DIR, '..');

/** Every location the tool reads or writes. Resolved from this file, never from the working directory. */
export const paths = {
    settings: path.join(ROOT_DIR, 'scraper-settings.json'),
    /** The user's own note template. Optional; the default template is used when it is absent. */
    userTemplate: path.join(ROOT_DIR, 'note-template.md'),
    defaultTemplate: path.join(APP_DIR, 'templates', 'default-note.md'),
    scrapes: path.join(ROOT_DIR, 'output', 'raw_data'),
    /** The untouched strings of the most recent scrape, for diagnosing a page Steam has changed. */
    lastRawScrape: path.join(ROOT_DIR, 'output', 'debug', 'last-scrape-raw.json'),
    /** The folder for the single-file exports (CSV and Markdown table). */
    library: path.join(ROOT_DIR, 'output'),
    notes: path.join(ROOT_DIR, 'output', 'obsidian_library'),
    storeCache: path.join(APP_DIR, '.cache', 'steam-store'),
} as const;
