# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local tool that scrapes a Steam profile's game list with Playwright into JSON, then optionally
turns that JSON into one Obsidian-flavoured Markdown note per game. It targets non-technical
Windows users: `setup.bat` installs everything and the interactive menu in `app/src/cli.ts` is the
intended entry point.

## Commands

All npm commands run from `app/`, not the repo root.

| Command | What it does |
| --- | --- |
| `npm install; npx playwright install` | Install dependencies and browser engines (what `setup.bat` does) |
| `npm start` | Interactive menu: scrape, convert, or both |
| `npm run convert` | JSON to Markdown only, no browser |
| `npm run scrape` | Scraper only. Needs `STEAM_ACCOUNT_ID` in the environment: `$env:STEAM_ACCOUNT_ID = '<id>'; npm run scrape` |
| `npx playwright test --reporter=list` | Scraper with Playwright's normal output, for debugging failures |

There is no build step, linter, or unit test suite.

- **`npm test` is the scraper, not a test suite.** The only `*.spec.ts` file is the scraper itself.
  It opens a headed Chromium window and waits 45 seconds for a human to scan a Steam QR code, so
  it cannot be run unattended as verification.
- `ts-node` is not in `package.json`; `npx` fetches it on first use.
- `npx tsc --noEmit` does not check the source: `tsconfig.json` includes only `*.ts` in `app/`,
  which misses `src/`. Type errors in `cli.ts` and `json-to-md.ts` surface when `ts-node` runs them.

## Architecture

Two stages joined by files on disk, both driven by `cli.ts`:

1. **Scrape** (`steam-library-scraper.spec.ts`). A Playwright test used as a script. `cli.ts`
   spawns `npx playwright test` as a child process and passes the Steam ID through the
   `STEAM_ACCOUNT_ID` environment variable. It writes
   `output/raw_data/SteamScrape_<id>_<timestamp>.json`.
2. **Convert** (`json-to-md.ts`, exported as `runConversion`). Picks a scrape file from
   `output/raw_data`, calls the public Steam store API (`/api/appdetails`) once per game with a
   1200 ms delay to stay under rate limits, and writes `output/obsidian_library/<game>.md`.

Things that span files:

- **Paths resolve from `__dirname`, not the working directory.** Settings and output live at the
  repo root, two levels above `app/src`: `scraper-settings.json` and `output/`.
- **`scraper-settings.json`** holds `steamAccountID` and an optional `markdownTemplate`. It is
  created by `setup.bat`, or by `cli.ts` on first run (ID only).
- **The Markdown template exists twice**: inside the `node -e` one-liner in `setup.bat` (written
  into `scraper-settings.json`) and as `DEFAULT_TEMPLATE` in `json-to-md.ts` (fallback when the
  settings file has no template). A template change has to be made in both, and the `setup.bat`
  copy is escaped for batch, Node, and a JS template literal at once.
- **Templates are executed, not just filled in.** `renderTemplate` evaluates every `${...}` with
  `new Function`. The variables in scope are the `context` object built in `runConversion`
  (`game`, `storeData`, `playtime`, `completionRate`, `releaseDateStr`, `isReleased`,
  `steamFeatures`, `summary`, `formatDuration`, `toWikiLink`, `Math`, `Date`). The matching regex
  stops at the first `}`, so an expression cannot contain a closing brace.
- **`clean-reporter.ts`** replaces Playwright's reporter and forwards only the test's stdout, so
  the end user sees just the script's own `console.log` lines. The side effect is that assertion
  failures and stack traces are hidden; use `--reporter=list` to see them.

Scraper assumptions that break silently when Steam changes its page:

- The profile URL is built as `steamcommunity.com/id/<id>`, so the ID must be a custom URL ID, not
  a numeric SteamID64.
- Login detection and field extraction match English UI text: `All Games`, `TOTAL PLAYED`,
  `LAST PLAYED`, `ACHIEVEMENTS`.
- Game rows are found as `div[role="button"]` containing an `img`.
- Lazy-loaded rows are loaded by pressing `End` 8 times, 1 second apart. That count is fixed, not
  based on library size.

## Git hygiene

- The root `.gitignore` covers what `setup.bat` and a run generate at the repo root:
  `scraper-settings.json`, `run_scraper.bat`, and `output/`. They contain the user's Steam ID and
  library data.
- `app/.gitignore` ignores `*.json` apart from an allowlist, which also excludes
  `package-lock.json`. Installs are therefore not reproducible from the repo.

## Licence

GPLv3 (`LICENSE`, and the header comment in each source file). New source files carry the same
header. The `"license": "ISC"` field in `app/package.json` contradicts this.
