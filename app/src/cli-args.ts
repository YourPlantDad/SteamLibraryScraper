/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

export const ACTIONS = ['scrape', 'csv', 'markdown', 'notes'] as const;
export type Action = (typeof ACTIONS)[number];

export type ParsedArgs =
    /** No arguments: open the menu. */
    | { kind: 'menu' }
    | { kind: 'run'; actions: Action[]; details: boolean }
    | { kind: 'invalid'; message: string };

export const USAGE =
    `Valid actions are: ${ACTIONS.join(', ')}. They run in the order given, for example "scrape csv".\n` +
    'Add --details to csv or markdown to include store details. Without arguments the menu opens.';

const isAction = (value: string): value is Action => (ACTIONS as readonly string[]).includes(value);

export function parseArgs(argv: string[]): ParsedArgs {
    if (argv.length === 0) return { kind: 'menu' };

    const actions: Action[] = [];
    let details = false;
    for (const arg of argv) {
        if (arg === '--details') details = true;
        else if (isAction(arg)) actions.push(arg);
        else return { kind: 'invalid', message: `Unknown argument: ${arg}` };
    }
    if (actions.length === 0) return { kind: 'invalid', message: '--details needs an action to apply to.' };
    return { kind: 'run', actions, details };
}
