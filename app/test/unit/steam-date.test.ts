/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseSteamDate, toIsoDate, toUnixSeconds } from '../../src/steam-date.ts';

// Built from local components so the tests hold in any time zone.
const NOW = new Date(2026, 0, 5, 12, 0, 0);

function iso(text: string, now: Date = NOW): string | null {
    const parsed = parseSteamDate(text, now);
    return parsed ? toIsoDate(parsed) : null;
}

describe('parseSteamDate', () => {
    it('accepts month-first and day-first forms with a year', () => {
        for (const text of ['Jun 12, 2023', '12 Jun, 2023', 'June 12 2023', '12 June, 2023', 'jun 12 2023', '  JUNE  12,  2023  ']) {
            assert.equal(iso(text), '2023-06-12', text);
        }
    });

    it('accepts Sept as well as Sep', () => {
        assert.equal(iso('Sept 5, 2023'), '2023-09-05');
        assert.equal(iso('5 sept 2023'), '2023-09-05');
        assert.equal(iso('Sep 5, 2023'), '2023-09-05');
    });

    it('accepts Today and Yesterday relative to now in local time', () => {
        assert.equal(iso('Today'), '2026-01-05');
        assert.equal(iso(' yesterday '), '2026-01-04');
        assert.equal(iso('Yesterday', new Date(2026, 2, 1, 0, 30)), '2026-02-28');
    });

    it('uses the current year for a year-less date that has already happened', () => {
        assert.equal(iso('Jan 3'), '2026-01-03');
        assert.equal(iso('3 Jan'), '2026-01-03');
        assert.equal(iso('Jan 5'), '2026-01-05');
    });

    it('rolls a year-less date in the future back a year', () => {
        assert.equal(iso('Dec 28'), '2025-12-28');
        assert.equal(iso('28 Dec'), '2025-12-28');
        assert.equal(iso('Jan 6'), '2025-01-06');
    });

    it('finds a leap day for a year-less Feb 29', () => {
        assert.equal(iso('Feb 29', new Date(2026, 5, 1)), '2024-02-29');
    });

    it('rejects anything that is not a full day', () => {
        for (const text of ['Feb 30, 2023', 'Feb 29, 2023', 'Jun 2023', 'Coming soon', 'Q3 2025', '', '2026', 'Jun 12, 23', '32 Jun 2023', '0 Jun 2023', 'Foo 12, 2023', 'Jun 12 2023 extra']) {
            assert.equal(parseSteamDate(text, NOW), null, JSON.stringify(text));
        }
    });
});

describe('toIsoDate and toUnixSeconds', () => {
    it('pads month and day', () => {
        assert.equal(toIsoDate({ year: 2011, month: 1, day: 9 }), '2011-01-09');
    });

    it('converts to local midnight', () => {
        const seconds = toUnixSeconds({ year: 2023, month: 6, day: 12 });
        const back = new Date(seconds * 1000);
        assert.deepEqual(
            [back.getFullYear(), back.getMonth(), back.getDate(), back.getHours(), back.getMinutes()],
            [2023, 5, 12, 0, 0],
        );
    });
});
