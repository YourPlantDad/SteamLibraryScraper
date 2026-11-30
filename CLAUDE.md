# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local tool that scrapes a Steam profile's game list with Playwright into JSON, then optionally
exports that JSON as one CSV file, one Markdown table, or one Obsidian-flavoured Markdown note per
game. It targets non-technical
Windows users: `setup.bat` installs everything and creates `run_scraper.bat`, which opens the
interactive menu in `app/src/main.ts`. `README.md` is the user manual; keep it true when behaviour
changes.

## Commands

All npm commands run from `app/`, not the repo root.

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run typecheck` | `tsc --noEmit` over `src/` and `test/` |
| `npm test` | Unit tests (`node:test`), no browser, no network |
| `node --test test/unit/<name>.test.ts` | One test file |
| `node --test --test-name-pattern="<text>" test/unit/<name>.test.ts` | One test |
| `npm run test:browser` | Page extraction against `test/browser/fixtures/` in headless Chromium. Needs `npx playwright install chromium` once |
| `node test/manual/tty-session.mjs` | Plays a keyboard session against the menu through a fake terminal and prints each screen |
| `node test/manual/progress-demo.ts` | Shows the live lookup status with a fake store, in about 7 seconds |
| `npm start` | The interactive menu |
| `npm run scrape`, `npm run export:csv`, `export:markdown`, `export:notes` | One action without the menu |
| `node src/main.ts scrape csv --details` | Several actions in order; `--details` adds store data to `csv` and `markdown` |

CI (`.github/workflows/ci.yml`) runs typecheck and unit tests on Linux and Windows, and the browser
test on Linux.

There is no build step. Node runs the `.ts` files directly through type stripping, which constrains
the code: erasable syntax only (no `enum`, `namespace` or constructor parameter properties),
`import type` for types, and relative imports spelled with the `.ts` extension. `tsconfig.json`
enforces all three. The minimum Node version is 22.18 and is stated in three places that must
agree: `engines` in `app/package.json`, the version check in `setup.bat`, and the CI matrix.

Playwright is the only runtime dependency. Do not add others; `fetch`, `node:test` and
`node:readline` cover the rest.

## What cannot be tested here

A real scrape needs a person to scan a Steam QR code, so nothing automated exercises
steamcommunity.com. There is no anonymous shortcut: Steam redirects the games page to its login
screen even for public profiles (checked 2026-11-30). The split in `app/src/scrape/` exists to keep
that untested surface small:

- `collectRows` in `scrape-library.ts` runs inside the page and only copies raw strings out of the
  DOM. It is serialised by Playwright, so it must stay self-contained (no references to anything
  outside its own body).
- `parse-row.ts` turns those strings into `GameData` in Node, as pure functions with unit tests.

The browser test proves the two halves still fit together, against a fixture that mirrors the
assumptions below. It does not prove the assumptions still hold on Steam. After changing anything
in `scrape-library.ts`, say that a live run is still needed.

Every scrape writes those raw strings to `output/debug/last-scrape-raw.json`. When values come out
wrong, read that file, turn the offending strings into unit tests for `parse-row.ts`, and fix the
parser; that needs no new login.

Assumptions about Steam's page, all in `scrape-library.ts`:

- The page is forced to English (`l=english` and a `Steam_Language` cookie) because the login
  check and the field labels match English text: `All Games`, `TOTAL PLAYED`, `LAST PLAYED`,
  `ACHIEVEMENTS`.
- Forcing English does not fix the number format. Steam formats numbers by the account's region:
  a decimal comma (`393,2 hours`) was seen on the English page on 2026-11-30. `parseLocalisedNumber`
  in `parse-row.ts` therefore never assumes which character is the decimal separator.
- A game row is a `div[role="button"]` containing an `img`; the name is the image's `alt` and the
  app ID comes from a link containing `/app/<id>`.
- Rows load lazily and stay in the DOM, so scrolling continues until the row count stops growing.
- The tab reads `All Games (<count>)`. This one is a guess that was never seen on the real page,
  which is why it only feeds a warning when fewer games were read than listed.

## Architecture

A scrape and three exports, joined by files on disk and all started from `main.ts`:

1. **Scrape** (`src/scrape/`): `scrapeLibrary` returns `GameData[]`, `scrape-files.ts` writes it to
   `output/raw_data/SteamScrape_<id>_<timestamp>.json` and finds the newest file for an ID.
2. **Single-file export** (`src/table/`): `exportLibrary` turns that array into
   `output/SteamLibrary_<id>.csv` or `.md`. `library-rows.ts` decides what a row holds; `csv.ts`
   and `markdown-table.ts` only serialise rows, so a new column is added in one place and a new
   format is one more serialiser.
3. **Notes** (`src/notes/`): `generateNotes` reads the same array, renders the template per game
   and writes `output/obsidian_library/<name>.md`.

Store data is optional for the single-file export and always used for notes. Both get it from
`src/store-api.ts`.

Things that span files:

- **`GameData` is a published format.** The JSON files are the tool's product and the README
  documents their fields, including `false` for a game that was never played. Treat a change to
  `src/types.ts` as a breaking change.
- **All locations come from `src/paths.ts`**, resolved from the source file, never the working
  directory. Everything the user owns lives in the repo root, outside `app/`, and is git-ignored:
  `scraper-settings.json`, `note-template.md`, `run_scraper.bat`, `output/`.
- **Templates are code.** `notes/template.ts` evaluates every `${...}` as JavaScript with
  `new Function`. The variables a template can use are the keys returned by `buildNoteContext` in
  `notes/note-context.ts`; they are documented in the README, so renaming one breaks users'
  templates. `app/templates/default-note.md` is the only copy of the default template.
- **Regenerating merges, it does not overwrite.** `notes/merge-note.ts` keeps frontmatter keys
  that the template does not compute, keys the user added, and everything below the line
  containing `KEEP_MARKER`. A change to how notes are written has to keep `mergeNote` idempotent,
  or every run rewrites every note.
- **Store lookups are throttled and cached.** Steam allows about 200 store requests per 5 minutes.
  `src/store-api.ts` spaces requests 1.5 s apart, backs off on HTTP 429, and caches answers under
  `app/.cache/steam-store/`. An existing note is never rewritten from a failed lookup.
- **The menu behaves differently at a keyboard and in a pipe**, decided by `isInteractive()` in
  `src/screen.ts`. At a keyboard it clears the screen before each menu, waits for Enter after each
  action so the result can be read, and shows store lookups as two lines that update in place.
  With piped input or output none of that happens and progress is plain lines. Command-line
  actions never clear or pause either. Check a change to this flow with the two scripts in
  `test/manual/`; the unit tests cannot see a terminal.
- **`src/prompt.ts` owns the keyboard.** readline keeps reading while an action runs, so its echo is
  muted unless a question is pending, and lines typed in the meantime are dropped instead of
  answering the next question. Ctrl+C is handled there too, because readline holds the terminal in
  raw mode and the signal never reaches the process.
- **Errors meant for the user are `UserFacingError`** (`src/types.ts`). `main.ts` prints their
  message alone and prints a stack trace for anything else.

## Open items

As of 2026-11-30. Remove an item when it is done.

- **Ctrl+C during a running export** is handled in `src/prompt.ts` but has only been checked in
  code. Nobody has pressed it in a real terminal yet.
- **Wide characters in the live status.** `fit()` in `src/screen.ts` cuts lines by character
  count, not terminal cells, so a game name with East Asian characters can wrap and leave a stray
  row. Fixing it needs a cell-width function.
- **The CSV has not been opened in a spreadsheet program.** It is comma-separated with a decimal
  point. The owner's Windows region uses a decimal comma, so a spreadsheet may misread the numbers
  on a plain double-click. No program was named to match, so the dialect was left standard.
- **The notes export hides its template line.** "Using the default note template: ..." is printed
  just before the lookup screen clears, so it is never seen at a keyboard.
- **The owner no longer uses Obsidian.** The per-game notes stay supported, but the single-file
  CSV and Markdown exports are what gets used. Weigh new work accordingly.

## setup.bat

- It is stored with CRLF line endings and `.gitattributes` marks `*.bat` as `-text` so that
  "Download ZIP" delivers them intact. Keep CRLF when editing it.
- It uses `goto` labels instead of parenthesised blocks on purpose: inside a block, `%errorlevel%`
  is expanded before the block runs.

## Licence

GPLv3 (`LICENSE`). Each source file starts with the short header found in `src/types.ts`.
