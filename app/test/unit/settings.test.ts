/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { loadSettings, migrateLegacyTemplate, parseSteamId, profileGamesUrl, saveSettings } from '../../src/settings.ts';
import { UserFacingError } from '../../src/types.ts';

describe('parseSteamId', () => {
    it('accepts a custom ID', () => {
        assert.deepEqual(parseSteamId('my_name-1'), { kind: 'custom', value: 'my_name-1' });
    });

    it('trims whitespace', () => {
        assert.deepEqual(parseSteamId('  bob  '), { kind: 'custom', value: 'bob' });
    });

    it('accepts exactly 17 digits as numeric', () => {
        assert.deepEqual(parseSteamId('76561198000000000'), { kind: 'numeric', value: '76561198000000000' });
    });

    it('treats 16 and 18 digits as custom IDs, since they fit the custom pattern', () => {
        assert.deepEqual(parseSteamId('7656119800000000'), { kind: 'custom', value: '7656119800000000' });
        assert.deepEqual(parseSteamId('765611980000000000'), { kind: 'custom', value: '765611980000000000' });
    });

    it('accepts profile addresses in all forms', () => {
        const custom = { kind: 'custom', value: 'bob' };
        assert.deepEqual(parseSteamId('https://steamcommunity.com/id/bob'), custom);
        assert.deepEqual(parseSteamId('https://steamcommunity.com/id/bob/'), custom);
        assert.deepEqual(parseSteamId('https://www.steamcommunity.com/id/bob/games/?tab=all'), custom);
        assert.deepEqual(parseSteamId('http://steamcommunity.com/id/bob?x=y'), custom);
        assert.deepEqual(parseSteamId('steamcommunity.com/id/bob'), custom);
        assert.deepEqual(parseSteamId('www.steamcommunity.com/id/bob/'), custom);
        const numeric = { kind: 'numeric', value: '76561198000000000' };
        assert.deepEqual(parseSteamId('steamcommunity.com/profiles/76561198000000000?x=y'), numeric);
        assert.deepEqual(parseSteamId('https://steamcommunity.com/profiles/76561198000000000/games'), numeric);
    });

    it('rejects what is not an ID', () => {
        assert.equal(parseSteamId(''), null);
        assert.equal(parseSteamId('   '), null);
        assert.equal(parseSteamId('two words'), null);
        assert.equal(parseSteamId('a'), null);
        assert.equal(parseSteamId('x'.repeat(33)), null);
        assert.equal(parseSteamId('bob!'), null);
        assert.equal(parseSteamId('https://example.com/id/bob'), null);
        assert.equal(parseSteamId('https://steamcommunity.com/profiles/123'), null);
        assert.equal(parseSteamId('https://steamcommunity.com/'), null);
    });
});

describe('profileGamesUrl', () => {
    it('builds the custom-ID address in English', () => {
        assert.equal(
            profileGamesUrl({ kind: 'custom', value: 'bob' }),
            'https://steamcommunity.com/id/bob/games/?tab=all&l=english',
        );
    });

    it('builds the numeric address', () => {
        assert.equal(
            profileGamesUrl({ kind: 'numeric', value: '76561198000000000' }),
            'https://steamcommunity.com/profiles/76561198000000000/games/?tab=all&l=english',
        );
    });
});

describe('settings files', () => {
    let dir: string;
    let file: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slscraper-settings-'));
        file = path.join(dir, 'scraper-settings.json');
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('loadSettings returns {} for a missing file', () => {
        assert.deepEqual(loadSettings(file), {});
    });

    it('loadSettings throws a UserFacingError naming the file when it is corrupt', () => {
        fs.writeFileSync(file, '{ not json');
        assert.throws(
            () => loadSettings(file),
            (error: unknown) => {
                assert.ok(error instanceof UserFacingError);
                assert.ok(error.message.includes(file));
                return true;
            },
        );
    });

    it('loadSettings throws when the file holds an array or a scalar', () => {
        fs.writeFileSync(file, '[1,2]');
        assert.throws(() => loadSettings(file), UserFacingError);
        fs.writeFileSync(file, '"text"');
        assert.throws(() => loadSettings(file), UserFacingError);
        fs.writeFileSync(file, 'null');
        assert.throws(() => loadSettings(file), UserFacingError);
    });

    it('saveSettings keeps unknown keys, merges and pretty-prints', () => {
        fs.writeFileSync(file, JSON.stringify({ steamAccountID: 'old', other: { a: 1 } }));
        const result = saveSettings(file, { steamAccountID: 'new' });
        assert.deepEqual(result, { steamAccountID: 'new', other: { a: 1 } });
        const text = fs.readFileSync(file, 'utf-8');
        assert.deepEqual(JSON.parse(text), result);
        assert.ok(text.includes('\n  "steamAccountID"'));
    });

    it('saveSettings creates the file and removes keys patched to undefined', () => {
        saveSettings(file, { steamAccountID: 'bob', extra: 1 });
        const result = saveSettings(file, { extra: undefined });
        assert.deepEqual(result, { steamAccountID: 'bob' });
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf-8')), { steamAccountID: 'bob' });
    });

    it('saveSettings refuses to overwrite a corrupt file', () => {
        fs.writeFileSync(file, 'garbage');
        assert.throws(() => saveSettings(file, { steamAccountID: 'bob' }), UserFacingError);
        assert.equal(fs.readFileSync(file, 'utf-8'), 'garbage');
    });

    describe('migrateLegacyTemplate', () => {
        it('writes the template file and strips the key', () => {
            fs.writeFileSync(file, JSON.stringify({ steamAccountID: 'bob', markdownTemplate: '# ${name}' }));
            const templateFile = path.join(dir, 'note-template.md');
            assert.equal(migrateLegacyTemplate(file, templateFile), true);
            assert.equal(fs.readFileSync(templateFile, 'utf-8'), '# ${name}');
            assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf-8')), { steamAccountID: 'bob' });
        });

        it('does not overwrite an existing template file but still strips the key', () => {
            fs.writeFileSync(file, JSON.stringify({ markdownTemplate: 'legacy' }));
            const templateFile = path.join(dir, 'note-template.md');
            fs.writeFileSync(templateFile, 'mine');
            assert.equal(migrateLegacyTemplate(file, templateFile), false);
            assert.equal(fs.readFileSync(templateFile, 'utf-8'), 'mine');
            assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf-8')), {});
        });

        it('changes nothing without the key, or when it is empty', () => {
            const templateFile = path.join(dir, 'note-template.md');
            assert.equal(migrateLegacyTemplate(file, templateFile), false);
            assert.equal(fs.existsSync(file), false);

            const content = JSON.stringify({ steamAccountID: 'bob', markdownTemplate: '' });
            fs.writeFileSync(file, content);
            assert.equal(migrateLegacyTemplate(file, templateFile), false);
            assert.equal(fs.readFileSync(file, 'utf-8'), content);
            assert.equal(fs.existsSync(templateFile), false);
        });
    });
});
