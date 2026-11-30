/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import fs from 'node:fs';
import path from 'node:path';
import { UserFacingError } from '../types.ts';
import type { GameData } from '../types.ts';
import { assignNoteNames } from './filenames.ts';
import { mergeNote } from './merge-note.ts';
import { buildNoteContext } from './note-context.ts';
import type { StoreClient } from './store-api.ts';
import { compileTemplate } from './template.ts';
import { formatDuration } from './text.ts';

export interface GenerateNotesOptions {
    games: GameData[];
    templateSource: string;
    outputDir: string;
    store: StoreClient;
    log: (line: string) => void;
    now?: Date;
}

export interface GenerateNotesResult {
    created: number;
    updated: number;
    unchanged: number;
    /** Existing notes left alone because the store could not be reached. */
    skipped: number;
    /** Notes written without store data (status `missing` or `error`). */
    withoutStoreData: number;
    /** Distinct render-time errors. */
    templateErrors: string[];
}

const STORE_INTERVAL_MS = 1500;

function readIfExists(file: string): string | null {
    try {
        return fs.readFileSync(file, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
}

export async function generateNotes(options: GenerateNotesOptions): Promise<GenerateNotesResult> {
    const { games, outputDir, store, log } = options;
    const now = options.now ?? new Date();

    const template = compileTemplate(options.templateSource);
    if (template.problems.length > 0) {
        throw new UserFacingError(
            `The note template has syntax problems:\n${template.problems.map(p => `  - ${p}`).join('\n')}`,
        );
    }

    fs.mkdirSync(outputDir, { recursive: true });
    const names = assignNoteNames(games);

    const uncached = games.filter(game => !store.isCached(game.steamAppID)).length;
    if (uncached > 0) {
        const noun = uncached === 1 ? 'game needs' : 'games need';
        log(`${uncached} ${noun} a Steam store lookup, which takes about ${formatDuration(uncached * STORE_INTERVAL_MS)}.`);
    }

    const result: GenerateNotesResult = {
        created: 0,
        updated: 0,
        unchanged: 0,
        skipped: 0,
        withoutStoreData: 0,
        templateErrors: [],
    };
    const templateErrors = new Set<string>();

    for (const [index, game] of games.entries()) {
        const noteName = names.get(game)!;
        const prefix = `[${index + 1}/${games.length}] ${noteName}:`;
        const lookup = await store.lookup(game.steamAppID);
        const storeData = lookup.status === 'found' ? lookup.data : null;

        const rendered = template.render({ ...buildNoteContext(game, storeData, noteName, now) });
        for (const error of rendered.errors) templateErrors.add(error);
        const generated = rendered.text.replace(/\r\n/g, '\n');

        const file = path.join(outputDir, `${noteName}.md`);
        const existing = readIfExists(file);
        const noData = lookup.status === 'found' ? '' : ' (no store data)';

        if (existing === null) {
            fs.writeFileSync(file, generated, 'utf8');
            result.created += 1;
            if (lookup.status !== 'found') result.withoutStoreData += 1;
            log(`${prefix} created${noData}`);
        } else if (lookup.status === 'error') {
            result.skipped += 1;
            log(`${prefix} skipped, kept the existing note (${lookup.reason})`);
        } else {
            const current = existing.replace(/\r\n/g, '\n');
            const merged = mergeNote({ existing: current, generated, template: options.templateSource });
            if (merged === current) {
                result.unchanged += 1;
                log(`${prefix} unchanged${noData}`);
            } else {
                fs.writeFileSync(file, merged, 'utf8');
                result.updated += 1;
                if (lookup.status !== 'found') result.withoutStoreData += 1;
                log(`${prefix} updated${noData}`);
            }
        }
    }

    result.templateErrors = [...templateErrors];
    return result;
}
