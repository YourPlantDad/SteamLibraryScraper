/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toCsv } from '../../src/table/csv.ts';
import type { LibraryRow } from '../../src/table/library-rows.ts';

const BASIC_HEADER =
    'Name,App ID,Playtime (hours),Last played,Achievements unlocked,Achievements total,Completion (%),Store page';
const DETAIL_HEADER = ',Release date,Developers,Publishers,Genres,Metacritic';

function row(overrides: Partial<LibraryRow> = {}): LibraryRow {
    return {
        name: 'Portal',
        steamAppID: 400,
        playtimeHours: 1.5,
        lastPlayed: '2023-07-17',
        achievementsUnlocked: 2,
        achievementsTotal: 4,
        completionPercent: 50,
        storeUrl: 'https://store.steampowered.com/app/400',
        details: null,
        ...overrides,
    };
}

/** The lines without the BOM, split on CRLF; the last element is '' because of the final CRLF. */
function lines(csv: string): string[] {
    return csv.slice(1).split('\r\n');
}

describe('toCsv', () => {
    it('starts with a BOM and ends every line, the last included, with CRLF', () => {
        const csv = toCsv([row(), row({ name: 'B' })]);
        assert.equal(csv[0], '﻿');
        assert.ok(csv.endsWith('\r\n'));
        assert.equal(lines(csv).length, 4);
        assert.ok(!csv.slice(1).replace(/\r\n/g, '').includes('\n'));
    });

    it('writes the basic header for an empty list', () => {
        assert.equal(toCsv([]), `﻿${BASIC_HEADER}\r\n`);
    });

    it('adds the detail columns only when rows have details', () => {
        assert.equal(lines(toCsv([row()]))[0], BASIC_HEADER);
        const detailed = row({
            details: { releaseDate: '2011-11-09', developers: ['Valve', 'B'], publishers: ['Valve'], genres: ['Action', 'Puzzle'], metacritic: 90 },
        });
        const out = lines(toCsv([detailed]));
        assert.equal(out[0], BASIC_HEADER + DETAIL_HEADER);
        assert.equal(
            out[1],
            'Portal,400,1.5,2023-07-17,2,4,50,https://store.steampowered.com/app/400,2011-11-09,Valve; B,Valve,Action; Puzzle,90',
        );
    });

    it('leaves null completion and metacritic empty and numbers unquoted with a point', () => {
        const out = lines(toCsv([row({ playtimeHours: 1003.9, completionPercent: null, steamAppID: 0, storeUrl: '', lastPlayed: '' })]));
        assert.equal(out[1], 'Portal,0,1003.9,,2,4,,');
        const detailed = lines(toCsv([row({ details: { releaseDate: '', developers: [], publishers: [], genres: [], metacritic: null } })]));
        assert.ok(detailed[1]?.endsWith(',,,,,'));
    });

    it('quotes fields containing a comma, a quote or a newline and doubles quotes', () => {
        const out = lines(toCsv([row({ name: 'A, B' }), row({ name: 'Say "hi"' }), row({ name: 'two\nlines' }), row({ name: 'cr\rx' })]));
        assert.ok(out[1]?.startsWith('"A, B",'));
        assert.ok(out[2]?.startsWith('"Say ""hi""",'));
        assert.ok(csvHas(out, '"two\nlines",'));
        assert.ok(csvHas(out, '"cr\rx",'));
    });

    it('keeps a trademark sign and accents intact', () => {
        assert.ok(toCsv([row({ name: 'Borderlands™ 3: Pokémon' })]).includes('Borderlands™ 3: Pokémon,'));
    });

    it('guards against formula injection in text fields', () => {
        const out = lines(toCsv([row({ name: '=SUM(A1)' }), row({ name: '-1 Game' }), row({ name: '+x' }), row({ name: '@x' })]));
        assert.ok(out[1]?.startsWith("'=SUM(A1),"));
        assert.ok(out[2]?.startsWith("'-1 Game,"));
        assert.ok(out[3]?.startsWith("'+x,"));
        assert.ok(out[4]?.startsWith("'@x,"));
    });

    it('guards detail text fields too, and joins lists with "; "', () => {
        const detailed = row({
            details: { releaseDate: '-', developers: ['=evil', 'ok'], publishers: [], genres: ['@g'], metacritic: null },
        });
        const line = lines(toCsv([detailed]))[1] ?? '';
        assert.ok(line.includes(",'-,'=evil; ok,,'@g,"));
    });
});

function csvHas(parts: string[], needle: string): boolean {
    return parts.join('\r\n').includes(needle);
}
