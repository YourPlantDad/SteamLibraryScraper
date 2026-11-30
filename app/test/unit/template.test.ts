/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { compileTemplate } from '../../src/notes/template.ts';

function render(source: string, context: Record<string, unknown> = {}): string {
    const compiled = compileTemplate(source);
    assert.deepEqual(compiled.problems, []);
    const { text, errors } = compiled.render(context);
    assert.deepEqual(errors, []);
    return text;
}

describe('compileTemplate', () => {
    it('substitutes context variables', () => {
        assert.equal(render('Hi ${name}!', { name: 'Ada' }), 'Hi Ada!');
    });

    it('renders null and undefined as empty and everything else through String', () => {
        assert.equal(render('[${a}][${b}][${c}][${d}][${e}]', { a: null, b: undefined, c: 0, d: false, e: [1, 2] }), '[][][0][false][1,2]');
    });

    it('handles nested braces', () => {
        assert.equal(render('${ {a: 1}.a }'), '1');
        assert.equal(render('${ [1, 2].map(n => { return n * 2; }).join() }!'), '2,4!');
    });

    it('handles a closing brace inside a string', () => {
        assert.equal(render('${ "a}b" }|${ \'}\' }'), 'a}b|}');
    });

    it('handles the regex-with-quote expression from the default template', () => {
        assert.equal(render('"[[${game.name.replace(/"/g, \'\\\\"\')}]]"', { game: { name: 'The "One"' } }), '"[[The \\"One\\"]]"');
    });

    it('handles a nested template literal', () => {
        assert.equal(render('${ `x${ 1 + 1 }y` }', {}), 'x2y');
    });

    it('renders an escaped dollar-brace literally', () => {
        assert.equal(render('cost \\${5} and ${1}'), 'cost ${5} and 1');
    });

    it('normalises CRLF', () => {
        assert.equal(render('a\r\nb ${1}\r\n'), 'a\nb 1\n');
    });

    it('reports an unterminated expression with its line and keeps it as text', () => {
        const compiled = compileTemplate('line one\nline ${ two');
        assert.equal(compiled.problems.length, 1);
        assert.match(compiled.problems[0]!, /^Line 2: /);
        assert.equal(compiled.render({}).text, 'line one\nline ${ two');
    });

    it('reports a syntax error with the engine message', () => {
        const compiled = compileTemplate('ok\n\n${ 1 + }');
        assert.equal(compiled.problems.length, 1);
        assert.match(compiled.problems[0]!, /^Line 3: .*Unexpected/);
    });

    it('keeps the original text and records an error when an expression throws', () => {
        const compiled = compileTemplate('a ${ missing.prop } b ${ 1 }');
        const { text, errors } = compiled.render({});
        assert.equal(text, 'a ${ missing.prop } b 1');
        assert.equal(errors.length, 1);
        assert.match(errors[0]!, /^Template expression \$\{ missing\.prop \} failed: /);
    });

    it('can render repeatedly and with a different key set', () => {
        const compiled = compileTemplate('${a}');
        assert.equal(compiled.render({ a: 1 }).text, '1');
        assert.equal(compiled.render({ a: 2 }).text, '2');
        const { text, errors } = compiled.render({ b: 3 });
        assert.equal(text, '${a}');
        assert.equal(errors.length, 1);
    });

    it('compiles the default note template with no problems', () => {
        const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'templates', 'default-note.md'), 'utf8');
        assert.deepEqual(compileTemplate(source).problems, []);
    });
});
