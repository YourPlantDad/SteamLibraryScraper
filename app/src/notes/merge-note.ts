/*
    Steam Library Scraper
    Copyright (C) 2025-2026 Allard van der Willik - YourPlantDad
    License: GPLv3
*/

export const KEEP_MARKER = 'steam-library-scraper:keep-below';

interface Block {
    /** null for lines before the first key. */
    key: string | null;
    lines: string[];
}

interface Document {
    /** null when the document has no frontmatter. */
    blocks: Block[] | null;
    body: string[];
}

const KEY_LINE = /^([A-Za-z0-9_-]+):/;

function parseDocument(text: string): Document {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const close = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
    if (close === -1) return { blocks: null, body: lines };

    const blocks: Block[] = [];
    for (const line of lines.slice(1, close)) {
        const key = KEY_LINE.exec(line)?.[1];
        const current = blocks[blocks.length - 1];
        if (key !== undefined) blocks.push({ key, lines: [line] });
        else if (current) current.lines.push(line);
        else blocks.push({ key: null, lines: [line] });
    }
    return { blocks, body: lines.slice(close + 1) };
}

function firstBlock(blocks: Block[], key: string): Block | undefined {
    return blocks.find(block => block.key === key);
}

function mergeFrontmatter(existing: Block[], generated: Block[], template: string): Block[] {
    const templateBlocks = parseDocument(template).blocks;
    const isStatic = (key: string): boolean => {
        const block = templateBlocks ? firstBlock(templateBlocks, key) : undefined;
        return block !== undefined && !block.lines.some(line => line.includes('${'));
    };

    const generatedKeys = new Set(generated.map(block => block.key));
    const merged = generated.map(block => {
        if (block.key === null || !isStatic(block.key)) return block;
        return firstBlock(existing, block.key) ?? block;
    });
    for (const block of existing) {
        if (block.key !== null && !generatedKeys.has(block.key)) merged.push(block);
    }
    return merged;
}

function markerIndex(lines: string[]): number {
    return lines.findIndex(line => line.includes(KEEP_MARKER));
}

function mergeBody(existing: string[], generated: string[]): string[] {
    const generatedMarker = markerIndex(generated);
    const existingMarker = markerIndex(existing);
    if (generatedMarker === -1 || existingMarker === -1) return generated;
    return [...generated.slice(0, generatedMarker + 1), ...existing.slice(existingMarker + 1)];
}

/**
 * Regenerating refreshes the computed properties and the part above the keep marker, and leaves
 * what the user added in Obsidian alone.
 */
export function mergeNote(input: { existing: string; generated: string; template: string }): string {
    const existing = parseDocument(input.existing);
    const generated = parseDocument(input.generated);

    const body = mergeBody(existing.body, generated.body);
    if (generated.blocks === null) return body.join('\n');

    const blocks = existing.blocks
        ? mergeFrontmatter(existing.blocks, generated.blocks, input.template)
        : generated.blocks;
    return ['---', ...blocks.flatMap(block => block.lines), '---', ...body].join('\n');
}
