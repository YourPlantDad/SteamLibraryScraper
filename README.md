# Steam Library Scraper
A fast tool to scrape your Steam game library stats into a generic JSON format using [Playwright](https://playwright.dev/). It can also export the library as a single CSV or Markdown file, or as one Markdown note per game for an [Obsidian](https://obsidian.md/) vault.

## Security & Privacy
**Is this safe? Yes.** _But that's exactly what any malicious actor would say..._ This script runs entirely on your local machine. I (the creator) have zero access to your account. I cannot see your password, your QR code, or your library data. You are logging into Steam directly. Playwright simply opens a standard Chromium browser instance on your computer. When you scan the QR code, you are authenticating directly with Valve's servers, exactly the same as if you opened Chrome or Firefox yourself. The login is not saved: the browser starts empty every time and is closed when the scrape is done.

The only servers this tool talks to are Valve's:
- **steamcommunity.com**, to read your games list in the browser window.
- **store.steampowered.com**, only when you export with store details or generate notes. It asks the public store API for each game's description, developers, genres and cover image. Only the game's app ID is sent.

### Common Sense Disclaimer
While this script is safe, you should always use common sense when running code from the internet:
- **Read the code.** Everything that touches Steam is in two files: `app/src/scrape/scrape-library.ts` drives the browser and `app/src/store-api.ts` calls the store API. It is open-source specifically so you can verify that it only scrapes text and does not steal data.
- **Verify the URL.** When the browser opens, check the address bar to ensure you are truly on steamcommunity.com before scanning your QR code.

**If you have doubts, don't run it. Security is your responsibility.**

## Usage Guide (Windows)
Follow these steps carefully. You do not need to be a programmer to use this!

### Step 1: Install
1. Download this folder to your computer (green **Code** button > **Download ZIP**, then unzip it).
2. Double-click **`setup.bat`**.
3. If [Node.js](https://nodejs.org/) is missing or too old, its installer opens. Finish it, close the window, and double-click `setup.bat` again.
4. Wait while the tool and its browser are downloaded. _(This might take a few minutes.)_

Setup creates **`run_scraper.bat`** next to `setup.bat`. That is what you use from now on.

### Step 2: Run
Double-click **`run_scraper.bat`**.

The first time, it asks for your Steam ID. Any of these work:
- your custom ID: the text at the end of steamcommunity.com/id/**YOUR_ID_HERE**
- the 17-digit number at the end of steamcommunity.com/profiles/**76561198000000000**
- the whole address of your Steam profile, copied from your browser

Then pick an option by typing its number:

| Option | What it does |
| --- | --- |
| 1. Scrape my Steam library | Opens a browser, reads your games list, saves a JSON file |
| 2. Export my library (CSV, Markdown or notes) | Turns your most recent JSON file into the format you pick |
| 3. Scrape, then export | Does 1 and then 2 |
| 4. Change Steam ID | Saves a different Steam ID |
| 5. Exit | Closes the tool |

Exporting asks which format you want:

| Format | What you get |
| --- | --- |
| 1. One CSV file | `output/SteamLibrary_[YourID].csv`, one row per game, for a spreadsheet |
| 2. One Markdown file | `output/SteamLibrary_[YourID].md`, a table of all games |
| 3. One Markdown note per game | A folder of notes for Obsidian, see [below](#one-note-per-game-obsidian) |

### Step 3: Log in & Wait
When you scrape:
1. A real browser window (Chromium) opens and loads Steam.
2. Scan the QR Code using the Steam Mobile App on your phone. You have 5 minutes.
3. Leave the window alone after scanning.
4. The script detects that you are logged in, scrolls through your games, and saves the data.
5. When it says "Done!", look in the `output/raw_data` folder for a file named `SteamScrape_[YourID]_[date and time].json`.

### Without setup.bat (Mac, Linux, or if you prefer a terminal)
You need [Node.js](https://nodejs.org/) 22.18 or newer (the "LTS" version is fine). Then, in a terminal opened in this folder:
```bash
cd app
npm ci --omit=dev
npx playwright install chromium
npm start
```
To skip the menu, name what you want instead: `npm run scrape`, `npm run export:csv`, `npm run export:markdown` or `npm run export:notes`. Several steps in one go, with store details: `node src/main.ts scrape csv --details`.

## Output
### JSON
One file per scrape in `output/raw_data`:
```JSON
[
  {
    "name": "The Binding of Isaac: Rebirth",
    "steamAppID": 250900,
    "playtime": 1003.9,         //Hours played
    "lastPlayed": 1689552000,   //Last played in Unix time (seconds)
    "myAchievements": 637,
    "totalAchievements": 641
  },
  {
    "name": "Half-Life 2",
    "steamAppID": 220,
    "playtime": false,          //false is displayed when the game has not been played
    "lastPlayed": false,
    "myAchievements": 0,
    "totalAchievements": 33
  }
]
```
_(The comments are only here to explain the fields. The real file has none.)_

### If a number looks wrong
Every scrape also saves the exact text it read from the page, before any interpretation, to `output/debug/last-scrape-raw.json`. If a playtime, date or achievement count is off, that file shows what Steam displayed. Please include it when you report a problem. It holds the same information as the scrape itself, nothing more.

### One file: CSV or Markdown
Both hold the same columns, sorted by playtime, and are overwritten every time you export, so they always show your latest scrape:

| Column | Example |
| --- | --- |
| Name | The Binding of Isaac: Rebirth |
| App ID | 250900 |
| Playtime (hours) | 1003.9 |
| Last played | 2023-07-17 |
| Achievements unlocked / total | 637 / 641 |
| Completion (%) | 99 |
| Store page | https://store.steampowered.com/app/250900 |

The export asks whether to **add details from the Steam store**. Say yes to also get the release date, developers, publishers, genres and Metacritic score. That needs a lookup per game, see [Store details take time](#store-details-take-time).

The CSV uses commas between fields and a point in decimals (`1003.9`), which is what most programs expect. A spreadsheet program set to a region that writes decimals with a comma may misread the numbers when you just double-click the file; use its import dialog and tell it the file uses English number formatting.

### One note per game (Obsidian)
One note per game in `output/obsidian_library`, with YAML properties (playtime, achievements, genres, developers, release date, tags) and a short description, cover image and links. Copy the folder into your Obsidian vault. Notes always include store details.

### Store details take time
The first export with store details looks up every game in the Steam store, at one game per 1.5 seconds to stay within Steam's rate limits. A library of 500 games takes about 13 minutes. The answers are cached on your computer for 30 days, so later exports take seconds. The tool tells you how many games are already cached before it asks whether to add the details.

### Your edits to notes are kept
You can generate the notes again after every scrape. The stats are refreshed and your own additions survive:
- **Properties the template does not calculate** keep the value you gave them. In the default layout that is `personalRating`, `type` and `platform`.
- **Properties you added yourself** are kept.
- **Everything under the "My Notes" heading** is kept. The line right below that heading (`%% steam-library-scraper:keep-below ... %%`, invisible in Obsidian's reading view) marks the spot; leave it in place.

Everything else in a note is rewritten on every run.

### Changing the layout of the notes
1. Copy `app/templates/default-note.md` to the folder that holds `setup.bat` and name the copy **`note-template.md`**.
2. Edit the copy. The tool uses it from then on; delete it to go back to the default.

Every `${...}` in the template is a small piece of JavaScript that is filled in per game:

| Name | What it holds |
| --- | --- |
| `game` | The game as in the JSON file: `game.name`, `game.steamAppID`, `game.playtime`, `game.lastPlayed`, `game.myAchievements`, `game.totalAchievements` |
| `storeData` | Everything the Steam store returned for the game, or `null`. For example `storeData?.developers`, `storeData?.genres`, `storeData?.header_image` |
| `noteName` | The note's file name without `.md` |
| `playtime` | Hours played, `0` when never played |
| `completionRate` | Achievements unlocked, as a whole percentage |
| `releaseDateStr` | Release date as `2011-11-09`, or Steam's own text such as `Coming soon` |
| `isReleased` | `true` or `false` |
| `steamFeatures` | List of the store's feature labels, such as `Single-player` |
| `summary` | The store's short description on one line |
| `formatDuration(milliseconds)` | Writes a duration out, such as `12 hours and 30 minutes` |
| `toWikiLink(text)` | Writes a YAML list item that links to a note: `  - "[[text]]"` |

A template is code that runs on your computer. Only use a template you wrote or have read.

## Development
```bash
cd app
npm ci
npm run typecheck      # type-check with the TypeScript compiler
npm test               # unit tests
npm run test:browser   # runs the page extraction against a hand-written fixture page in headless Chromium
```
Node runs the TypeScript sources directly, so there is no build step.

## License
[GPLv3](LICENSE).
