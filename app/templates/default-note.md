---
title: "[[${game.name.replace(/"/g, '\\"')}]]"
releaseDate: ${releaseDateStr}
developers:
${storeData?.developers?.map(d => toWikiLink(d)).join('\n') || ""}
publishers:
${storeData?.publishers?.map(p => toWikiLink(p)).join('\n') || ""}
genres:
${storeData?.genres?.map(g => toWikiLink(g.description)).join('\n') || ""}
url: https://store.steampowered.com/app/${game.steamAppID}
released: ${isReleased}
metacriticRating: ${storeData?.metacritic?.score || 0}
played: ${playtime > 0}
playtimeHours: ${playtime}
achievementsTotal: ${game.totalAchievements}
achievementsUnlocked: ${game.myAchievements}
completionRate: ${completionRate}%
personalRating: 0
type: game
platform: steam
id: ${game.steamAppID}
tags:
  - steamgame
  - ${playtime > 0 ? (playtime > 2 ? "status/playing" : "status/backlog") : "status/wishlist"}
image: ${storeData?.header_image || ""}
---
![Cover](${storeData?.header_image || ""})

> [!summary] Description
> ${summary}

## 📊 My Stats
- **Status**: ${playtime > 0 ? (playtime > 2 ? "Playing" : "Backlog") : "Wishlist/Backlog"}
- **Playtime**: ${formatDuration(playtime * 3600000)} (${playtime} hours)
- **Last Played**: ${game.lastPlayed ? new Date(Number(game.lastPlayed) * 1000).toLocaleDateString() : "Never"}
- **Completion**: ${completionRate}% (${game.myAchievements}/${game.totalAchievements})

## 🔗 Links
- [Steam Store](https://store.steampowered.com/app/${game.steamAppID})
- [ProtonDB (Linux/Deck Compatibility)](https://www.protondb.com/app/${game.steamAppID})
- [SteamDB](https://steamdb.info/app/${game.steamAppID}/)

## 📝 My Notes
%% steam-library-scraper:keep-below (everything under this line is yours and is kept when the note is regenerated) %%
