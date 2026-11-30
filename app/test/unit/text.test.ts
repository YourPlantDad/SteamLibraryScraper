/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDuration, formatTimeLeft, htmlToPlainText } from '../../src/text.ts';

describe('htmlToPlainText', () => {
    it('turns br variants into a space and strips other tags', () => {
        assert.equal(htmlToPlainText('One<br>two<br/>three<BR />four <b>bold</b>'), 'One two three four bold');
    });

    it('decodes named, decimal and hex entities', () => {
        assert.equal(htmlToPlainText('Tom &amp; Jerry &lt;3 &quot;x&quot; &apos;y&apos; a&nbsp;b &#39;c&#39; &#x27;d&#x27;'), `Tom & Jerry <3 "x" 'y' a b 'c' 'd'`);
    });

    it('does not decode twice', () => {
        assert.equal(htmlToPlainText('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
    });

    it('leaves unknown or invalid entities alone', () => {
        assert.equal(htmlToPlainText('&bogus; &#99999999999;'), '&bogus; &#99999999999;');
    });

    it('collapses all whitespace, newlines included, into one line', () => {
        assert.equal(htmlToPlainText('  a \n\n b\t\tc\r\n<p>d</p>\n'), 'a b c d');
    });
});

describe('formatDuration', () => {
    it('formats below an hour as minutes and seconds', () => {
        assert.equal(formatDuration(0), '0 minutes and 0 seconds');
        assert.equal(formatDuration(61_000), '1 minute and 1 second');
        assert.equal(formatDuration(150_000), '2 minutes and 30 seconds');
        assert.equal(formatDuration(3_599_000), '59 minutes and 59 seconds');
    });

    it('rounds up to whole seconds', () => {
        assert.equal(formatDuration(1), '0 minutes and 1 second');
        assert.equal(formatDuration(1001), '0 minutes and 2 seconds');
    });

    it('formats an hour or more as hours and minutes, dropping seconds', () => {
        assert.equal(formatDuration(3_600_000), '1 hour and 0 minutes');
        assert.equal(formatDuration(3_600_000 + 61_000), '1 hour and 1 minute');
        assert.equal(formatDuration(2.5 * 3_600_000), '2 hours and 30 minutes');
    });

    it('treats negative, NaN and infinite input as zero', () => {
        for (const value of [-5, NaN, Infinity, -Infinity]) {
            assert.equal(formatDuration(value), '0 minutes and 0 seconds');
        }
    });
});

describe('formatTimeLeft', () => {
    it('says less than a minute under 60 seconds, and for bad input', () => {
        for (const ms of [0, 1500, 59_999, -1, NaN]) assert.equal(formatTimeLeft(ms), 'less than a minute left');
    });

    it('rounds to whole minutes', () => {
        assert.equal(formatTimeLeft(60_000), 'about 1 minute left');
        assert.equal(formatTimeLeft(89_000), 'about 1 minute left');
        assert.equal(formatTimeLeft(90_000), 'about 2 minutes left');
        assert.equal(formatTimeLeft(667 * 1500), 'about 17 minutes left');
    });
});
