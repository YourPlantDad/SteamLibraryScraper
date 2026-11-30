/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseArgs } from '../../src/cli-args.ts';

describe('parseArgs', () => {
    it('opens the menu without arguments', () => {
        assert.deepEqual(parseArgs([]), { kind: 'menu' });
    });

    it('keeps actions in the given order', () => {
        assert.deepEqual(parseArgs(['scrape', 'csv', 'notes']), {
            kind: 'run',
            actions: ['scrape', 'csv', 'notes'],
            details: false,
        });
    });

    it('accepts --details anywhere', () => {
        assert.deepEqual(parseArgs(['--details', 'markdown']), { kind: 'run', actions: ['markdown'], details: true });
        assert.deepEqual(parseArgs(['csv', '--details']), { kind: 'run', actions: ['csv'], details: true });
    });

    it('rejects an unknown argument, including the removed "all"', () => {
        assert.equal(parseArgs(['bogus']).kind, 'invalid');
        assert.equal(parseArgs(['scrape', 'all']).kind, 'invalid');
        assert.equal(parseArgs(['--detail', 'csv']).kind, 'invalid');
    });

    it('rejects --details without an action', () => {
        assert.equal(parseArgs(['--details']).kind, 'invalid');
    });
});
