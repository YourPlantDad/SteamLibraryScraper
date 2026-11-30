/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

export interface CompiledTemplate {
    /** Syntax problems found while compiling. Empty when the template is usable. */
    problems: string[];
    render(context: Record<string, unknown>): { text: string; errors: string[] };
}

type Part = { kind: 'text'; text: string } | { kind: 'expression'; code: string; raw: string };

type Evaluator = { fn: (...args: unknown[]) => unknown } | { error: string };

function wrap(code: string): string {
    return '"use strict"; return (' + code + '\n);';
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/**
 * Finds where an expression ends by asking the JS parser, the same way it ends a template
 * literal: the first closing brace that leaves a compilable expression wins. A hand-written
 * scanner would have to understand strings, regexes and nested templates itself.
 */
function findExpressionEnd(source: string, from: number): { end: number } | { message: string } {
    let lastMessage: string | null = null;
    let close = source.indexOf('}', from);
    while (close !== -1) {
        try {
            new Function(wrap(source.slice(from, close)));
            return { end: close };
        } catch (error) {
            lastMessage = errorMessage(error);
        }
        close = source.indexOf('}', close + 1);
    }
    if (lastMessage !== null) return { message: lastMessage };
    try {
        new Function(wrap(source.slice(from)));
        return { message: 'missing closing "}"' };
    } catch (error) {
        return { message: errorMessage(error) };
    }
}

export function compileTemplate(source: string): CompiledTemplate {
    const text = source.replace(/\r\n/g, '\n');
    const problems: string[] = [];
    const parts: Part[] = [];
    let literal = '';
    let i = 0;

    while (i < text.length) {
        if (text.startsWith('\\${', i)) {
            literal += '${';
            i += 3;
        } else if (text.startsWith('${', i)) {
            const found = findExpressionEnd(text, i + 2);
            if ('end' in found) {
                if (literal !== '') parts.push({ kind: 'text', text: literal });
                literal = '';
                parts.push({
                    kind: 'expression',
                    code: text.slice(i + 2, found.end),
                    raw: text.slice(i, found.end + 1),
                });
                i = found.end + 1;
            } else {
                const line = text.slice(0, i).split('\n').length;
                problems.push(`Line ${line}: ${found.message}`);
                literal += '${';
                i += 2;
            }
        } else {
            literal += text[i];
            i += 1;
        }
    }
    if (literal !== '') parts.push({ kind: 'text', text: literal });

    let builtFor: string | null = null;
    let evaluators = new Map<Part, Evaluator>();

    function build(keys: string[]): void {
        evaluators = new Map();
        for (const part of parts) {
            if (part.kind !== 'expression') continue;
            try {
                const fn = new Function(...keys, wrap(part.code)) as (...args: unknown[]) => unknown;
                evaluators.set(part, { fn });
            } catch (error) {
                evaluators.set(part, { error: errorMessage(error) });
            }
        }
        builtFor = keys.join('\0');
    }

    return {
        problems,
        render(context) {
            const keys = Object.keys(context);
            if (builtFor !== keys.join('\0')) build(keys);
            const values = keys.map(key => context[key]);
            const errors: string[] = [];
            let out = '';
            for (const part of parts) {
                if (part.kind === 'text') {
                    out += part.text;
                    continue;
                }
                const evaluator = evaluators.get(part)!;
                try {
                    if ('error' in evaluator) throw new Error(evaluator.error);
                    const value = evaluator.fn(...values);
                    out += value === null || value === undefined ? '' : String(value);
                } catch (error) {
                    out += part.raw;
                    errors.push(`Template expression \${${part.code}} failed: ${errorMessage(error)}`);
                }
            }
            return { text: out, errors };
        },
    };
}
