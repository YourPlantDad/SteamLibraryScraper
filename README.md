# Steam Library Scraper
A fast tool to scrape your Steam game library stats into a generic JSON format using [Playwright](https://playwright.dev/). It can also turn that JSON into one Markdown note per game, ready for an [Obsidian](https://obsidian.md/) vault.

## Security & Privacy
**Is this safe? Yes.** _But that's exactly what any malicious actor would say..._ This script runs entirely on your local machine. I (the creator) have zero access to your account. I cannot see your password, your QR code, or your library data. You are logging into Steam directly. Playwright simply opens a standard Chromium browser instance on your computer. When you scan the QR code, you are authenticating directly with Valve's servers, exactly the same as if you opened Chrome or Firefox yourself.

The only servers this tool talks to are Valve's:
- **steamcommunity.com**, to read your games list in the browser window.
- **store.steampowered.com**, only when you generate Markdown notes. It asks the public store API for each game's description, developers, genres and cover image. Only the game's app ID is sent.

### Common Sense Disclaimer
While this script is safe, you should always use common sense when running code from the internet:
- **Read the code.** The scraping logic is in `app/src/steam-library-scraper.spec.ts` and the Markdown export is in `app/src/json-to-md.ts`. It is open-source specifically so you can verify that it only scrapes text and does not steal data.
- **Verify the URL.** When the browser opens, check the address bar to ensure you are truly on steamcommunity.com before scanning your QR code.

**If you have doubts, don't run it. Security is your responsibility.**

## Usage Guide (Windows)
Follow these steps carefully. You do not need to be a programmer to use this!

### Step 1: Install
1. Download this folder to your computer (green **Code** button > **Download ZIP**, then unzip it).
2. Double-click **`setup.bat`**.
3. If [Node.js](https://nodejs.org/) is missing, the installer for it opens. Finish it, restart your computer, and double-click `setup.bat` again.
4. Wait while the tool and its browser are downloaded. _(This might take a few minutes.)_
5. When asked, type your **Steam Custom URL ID** and press **Enter**.
    - **Where do I find this?** Go to your Steam Profile in a web browser. Your ID is the text at the end of the URL: steamcommunity.com/id/**YOUR_ID_HERE**.
    - It has to be a custom ID. The long number in a steamcommunity.com/profiles/... URL does not work.

Setup creates two files next to `setup.bat`: `run_scraper.bat`, which starts the tool, and `scraper-settings.json`, which holds your Steam ID and the Markdown template.

### Step 2: Run
Double-click **`run_scraper.bat`** and pick an option by typing its number:

| Option | What it does |
| --- | --- |
| 1. Scrape my Steam library | Opens a browser, reads your games list, saves a JSON file |
| 2. Generate Markdown files from previous scrape | Turns a saved JSON file into Markdown notes |
| 3. Scrape and create Markdown files | Does 1 and then 2 |
| 4. Change Steam ID | Saves a different Steam ID |
| 5. Exit | Closes the tool |

### Step 3: Log in & Wait
When you scrape:
1. A real browser window (Chromium) opens and loads Steam.
2. Scan the QR Code using the Steam Mobile App on your phone. You have 45 seconds.
3. Do not touch the mouse after scanning.
4. The script detects that you are logged in, scrolls through your games, and saves the data.
5. When it says "Done!", look in the `output/raw_data` folder for a file named `SteamScrape_[YourID]_[date and time].json`.

### Without setup.bat (Mac, Linux, or if you prefer a terminal)
You need [Node.js](https://nodejs.org/) (the "LTS" version). Then, in a terminal opened in this folder:
```bash
cd app
npm install
npx playwright install
npm start
```
The tool asks for your Steam ID the first time you start it.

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

### Markdown
One note per game in `output/obsidian_library`, with YAML properties (playtime, achievements, genres, developers, release date, tags) and a short description, cover image and links. Copy the folder into your Obsidian vault.

Looking up each game takes a little over a second to stay within Steam's rate limits, so a library of 500 games takes about 10 minutes.

### Changing the Markdown layout
The layout of the notes is the `markdownTemplate` text in `scraper-settings.json`. Every `${...}` in it is a small piece of JavaScript that is filled in per game, for example `${game.name}` or `${playtime}`. The values you can use are `game`, `storeData`, `playtime`, `completionRate`, `releaseDateStr`, `isReleased`, `steamFeatures` and `summary`, plus the helpers `formatDuration` and `toWikiLink`.

## License
[GPLv3](LICENSE).
