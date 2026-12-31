# Rift Stats

A fast, ad-free League of Legends stats site that runs entirely on Cloudflare's free tier.

- **Champion stat board:** win rate (with ±95% margin of error), pick and ban rate, KDA, kill participation, CS, gold, damage, damage taken and crowd control per minute, damage share, gold difference vs lane opponent, vision and games. Every column sorts; filter by role, server, rank and one or more patches. The header row and champion column stay in view while the table scrolls (it scrolls inside its card). Hovering or tapping a per-minute number (CS, gold, damage, taken, crowd control) charts it in 3-minute windows: the average gained in 0-3, 3-6, ... 33-36 minutes, per minute, from timelines (`rateWindows` in `src/clear.ts`, stored as `rt`, served by `/api/champion?id=&rates=1`). A window counts only games that reached its end; under 10 games it is faded. Crowd control in timelines is another measure (time enemies spent controlled), so its windows are scaled to match the whole-game number in the table. Vision has no chart: timelines don't carry it.
  Decided by Steven (2026-12-06): no grades on the board (the champion page keeps its grade), no damage per gold, damage taken and crowd control added, 3-minute windows rather than the 1-minute values in docs/STATS-OVER-TIME.md.
- **Champion pages:** all of the above plus CS at 10 minutes, jungle clear speed (fastest and average first clear, by starting buff and team; jungle CS by 10 minutes, camps, scuttles), damage type, objective and building damage, damage taken and mitigated, ally healing and shielding, crowd control, first blood rate and game length; every rune's pick and win rate, builds (one card per keystone and secondary tree, with its spells, max order and first three items; choosing one shows its rune page as in the game with the picked runes ringed, its items on a game clock with skills and trinket swaps below, its skill order, spells and popular item builds, and on request components and the full item tree), win rate by game length and side, and every lane opponent met (searchable, sorted by games or win rate; under 1% of games dimmed); the Stats tab charts gold, CS, damage, damage taken and crowd control per minute in 3-minute windows (`rt`).
  The Jungle tab also plays full clear guides (`public/clips.js`, chosen by Steven 2026-12-31 to come before ability clips): 130 videos for 80 champions from bart1n's Season 16 playlist, up to one per kind of start, opening on the buff most junglers of that champion start at. They are YouTube embeds, credited, never copied (Riot's fan project rules warn against reusing others' footage), and cost no storage or bandwidth. Poster and player come from YouTube, the player only after pressing play. The list is by hand, so new videos need adding. The times are the ones in the videos' titles, not our measured ones.
  Decided by Steven (2026-12-19): each build row also lists up to 3 other popular builds for its keystone ("Also"), told apart by their first three finished items in order (boots and the support item left out), with their share of games that got three items and win rate.
  Decided by Steven (2026-12-19): as little page scrolling as possible. On screens wider than 900px the header and a one-line footer stay put and only the page area scrolls; champion pages pin their section and filter bar; the home stat board fills the leftover height with its own scroll. The whole page scales with the window (1600px wide = 100%, 80% to 135%, CSS `zoom` set in `app.js`, with `--app-h` as the zoomed window height). Phones scroll normally.
  Decided by Steven (2026-12-19): matchups list every opponent seen instead of a fixed best/worst eight; the Stats tab shows stats over the game; the Build tab uses the page width to cut scrolling. Decided by Steven (2026-12-20): the Builds card carries runes, shards, starting items, item orders and boots, so the separate Runes, Item order, Boots and Starting items cards are gone; the Build tab is Builds, Skill order and Summoner spells. Decided by Steven (2026-12-20): the Build tab fits one screen on wide windows without scrolling: the page scales to the shorter of 1600 wide or 900 tall (80% to 135%), ability text opens on a click under the header (icons sit in the header), skill order is compact (the most common skill per level in two rows of nine) beside Builds with summoner spells, and Builds lists its 3 most picked rows with the rest on request. Asked for by Steven (2026-12-21): item finish times and trinket swaps are tracked; each item icon carries its average finish time, and the first trinket swap sits next to summoner spells ("Spells and trinket") so the tab still fits one screen. Asked for by Steven (2026-12-23): the Stats tab compares each number with the role's average, weighted by games (the difference leads: a share, points for rates, or as is for numbers that can be negative; then "top 12%" among the role's picks, or a plain rank under 10 picks; the bar runs lowest to highest with a tick at the average, neutral rather than blue/red because more isn't always better); the side column gets "Over the game", the chosen row's items at their average finish times on a minute axis with trinket swaps as bars below it; and the Build tab is tidied (short column heads with the detail in a "?", arrows between items, the skill note in a "?", two max orders, two rows each of spells and trinkets, cards with a faint top band, Segoe UI Variable where available).
  Decided by Steven (2026-12-23): of three mockups (one big build, timeline first, cleaner table) the Build tab is the timeline, with the trinket on it. This replaces the item chain in each row, the "Over the game" side card and the "Spells and trinket" card. Each build row is a lane on one shared minute axis: items at their average finish times (nudged apart where they'd overlap, the time is printed), faded when that is after the average game ends (dashed line). Below them: the skill taken at each level at its real average time (`lm`; a role without enough of them keeps the level grid in Skill order instead), and the trinket: the starting one at 0, each first swap at its average minute, bars for when swaps happen. Things without a time (starting items, support item, Magical Footwear) sit in the Start column. Items without a recorded time get a dashed edge and only keep their order. Choosing a row opens its components, pick rates, other popular builds and the full item tree; skill order, spells, shards and the chosen keystone's per-game numbers sit in cards underneath. Decided by Steven (2026-12-23): level times are recorded for every role, not only junglers, so laners get the skills lane too; they fill in from games collected after the deploy.
  Asked for by Steven (2026-12-28): runes show like the shards do, a cleaner way to show alternative builds, and spells and skill order for each build. So a build is now a card to choose from instead of a row, and the page below is all about the chosen one (this replaces the lane per row, "Also" and the click-a-row tree). The rune page has every rune in its in-game place, so it can be copied by position; the most picked of each row is ringed (of the secondary tree, the two most picked rows), the rest are greyed, and shares under 10% are only on hover. It used to mark the most common exact page, which could ring a rune picked less than its neighbour. Spells, max orders and skill levels are counted per build (`bs`, `bx`, `bl`); a build with under 10 such games shows the role's, marked "all builds". Items and boots are still per keystone; shards, starting items, trinkets and level times are the role's.
  Asked for by Steven (2026-12-31): the timeline shows the branches. Under each item are its components in the order bought and up to two other items finished at that point (5% or more of the games that got there); choosing one makes the rest of the timeline, the item steps and the calculator link follow it. Item builds go past the third item, list the same items in another order as their own row (up to 12), and put the chosen row on the timeline. From the fourth item on, what comes next counts every game with the same items before it in any order, because few games share an exact order that long. Components are recorded for the first three items only (later ones are mostly bought at once), so later items show how they are built when finished among the first three.
- **Player lookup:** type `Name#TAG` to see rank, averages, champion pool and the last 10 matches, then click a match to see all 10 players.
- `/` focuses search from anywhere. Champion names, items and runes come from Riot's Data Dragon.

## How it works

One Cloudflare Worker does everything:

| Piece | What it is |
|---|---|
| `public/` | The site: plain HTML/CSS/JS, no framework, no build step. Served as static assets. |
| `src/api.ts` | `/api/*` routes: tier list, champion detail, player lookup, status, crawler progress. |
| `src/crawler.ts` | Runs inside a Durable Object that ticks every 8 seconds. Follows each server's Diamond I and Master+ ladders and visits whoever has played the most games it doesn't have, fetches those players' ranked games, adds them up in memory and saves in batches. |
| `src/stats.ts` | Pure logic: match JSON to stat rows, merging totals. |
| `src/pack.ts` | How a champion is stored: one compressed row per patch, with every server and rank in it. |
| D1 (SQLite) | Running totals per patch and champion (split by role, server and tier), crawler progress, response cache. |

It crawls **Diamond I and above** on the servers in `CRAWL_PLATFORMS` (KR, EUW, NA, EUNE, BR, VN): every Challenger and Grandmaster, the top 6,000 Masters by LP, and the first 10 pages of Diamond I (up to 2,050 players). **Who gets a visit** (decided by Steven 2026-12-19, replacing a fixed top-down order and then a forced 1-in-4 Diamond share): a visit costs one call and only pays off if it finds games we don't have, and about 72% of visits used to find nothing. Riot's ladders give each player's ranked wins and losses, so they are read every hour (one call per apex league, one per 205 Diamond players: about 13 calls per server an hour). A player's missing games are the games played since their last visit, less the ones of theirs saved since (from the 10 players listed in every match, counting games that ended after the ladder their visit used was read). The crawler visits whoever has the most missing, ties going to the higher rank and LP, and nobody at zero: a player who hasn't played, or whose games all came in through someone else, costs nothing. Players never visited count as 3 missing. Rank gets no extra weight, so Diamond is visited on its yield; add a weight if it crowds out Master+. Measured 2026-12-21, a day in: 0 of 19 sampled visits found nothing (was ~72%), 17.7 new matches a visit on average; but all were Master+ and Diamond had 0 games, as Diamonds only stayed saved from 2026-12-20 and start with smaller missing counts. Measured 2026-12-31: still none, against 64,788 Master games: no Diamond player had ever been visited, since each server has 2,000 to 2,600 Masters missing 20 or more games, and Diamond I changes so fast that about two thirds of its 2,050 players were back at the starting guess of 3. So every tenth visit on a server goes to the Diamond I player with the most missing games (`DIAMOND_EVERY`); if none is missing any, the turn goes to the others. The role rankings of numbers outside the champion list (`ranked` in a summary) are kept for everyone and, as `...:x`, for players with 10+ games on the champion, the default filter: about 70 KB more on rows of up to 1.04 MB (limit 2 MB). One line per player group would take several times that, so other player filters show those numbers without a rank and say so. Each server's progress is a `crawl_state` row (queue, recent match ids, timeline counts) and, from 2026-12-20, a `crawl_ladder` row with the ladder: about 1.03 MB for 9,050 players with game counts (about 115 bytes each, mostly Riot's 78-character ids; measured in a test). Both used to share one row capped at 1.5 MB, which every save trimmed the Diamond players from (live 2026-12-20: ladders stuck at about 7,000). If a ladder row would pass 1.8 MB, Diamond players and then the lowest Masters are dropped until it fits, since D1 refuses values over 2 MB. A server without a `crawl_ladder` row reads its ladder from the old `crawl_state` data. A match's rank is the rank of the ladder player it was found through, which is an approximation. Games from before the newest patch are skipped. China isn't available through Riot's public API.

**Item order and skill order** (`src/build.ts`) and **jungle clear times** (`src/clear.ts`) come from match timelines. While there are new matches to fetch, timelines get `TIMELINE_SHARE` of calls (35%); once every server in a region has run out, they get the rest. The match whose champions have the least recorded goes first, and matches whose champions all have 300 on that server and patch are skipped. The latest 1,000 waiting matches per server are kept in memory, so a restart loses them. Rare item paths, rune pages and starting items are dropped when a champion's row is saved, so the database stays small. An entry stays while it is among the most common (400 paths, 120 component orders, 120 boots times, 40 pages, 20 starts) of any one server and rank, and then keeps its numbers for all of them, so small servers' builds aren't crowded out. Riot doesn't record camp kills, so a clear is the exact moment a jungler reaches level 4 (by 4:00), with no kill, assist, death or shopping before it, at least 15 seconds after level 3, among the camps and without hitting champions at every minute mark on the way, confirmed at the next one by 24+ jungle CS, no lane CS and no more experience than camps give. The fastest clear shown is the fastest one another clear came within 4 seconds of. The starting buff is where they stood in the 1:00 snapshot. A **first path** is the start plus whatever came first: a full clear, a recall (first purchase after 1:30), a fight (kill, assist or death), or an invade (in the enemy jungle at 2:00 or 3:00, so short ones are missed). Camps taken by then come from the snapshots and can be off by one. **Component order** is what a player held for an item when finishing it, in the order bought. **Support item:** timelines log neither the World Atlas purchase nor its upgrades (checked on patch 16.24: none of 7,920 Thresh games has it in starting items, about 0.3% have the upgrade in the item order), so support rows open with the most common last step held at the end of the game (`it`), marked "quest", and it's left out of the item order. Junglers' rows open the same way with their most common pet from starting items, marked "start". **Boots times** are the minute plain boots and finished boots were first bought. **Item times** (`tm`) are the second each finished item was done, summed by its place in the order and the item ("2|3078"), so each item in a build row shows its average finish time on the game clock; up to 150 kept per row, ranked by total seconds. **Trinket swaps** (`tk`) are the first trinket other than the starting one, by the minute in steps of 2, or "kept" when there was none; Fiddlesticks' effigy and a late-logged starting ward don't count as swaps. Both start with games collected after 2026-12-21, so they fill in over the first days. **Stats by keystone** (`km`: game length, damage dealt, taken and mitigated, gold, CS, kills, deaths, assists, healing and shielding of allies) are summed per keystone like the other splits, from 2026-12-01 on; they make a row about 40% larger.

### Player filter
**Default: players with 10+ games on the champion** (decided by Steven 2026-12-21: builds and stats from players who know the champion; "All players" is a click away). On 16.24 that is 18% of games (123k of 680k) and 248 instead of 399 champion-roles with 100+ games, measured 2026-12-21. Pages can be limited to players with 5, 10, 25, 50 or 100 games on the champion, and to those who won 50%, 55% or 60% of them, picked in two menus (`src/players.ts`; asked for 2026-12-20, "a custom number of games / win rate, or at least more options"). Any number can't be offered: games are stored already graded into groups, so only the steps above exist. Each finer step adds groups to a champion's row; most games are by players under 5 games, so rows grow far less than the group count. A player is graded on their record **before** each game: grading them on the games being shown would pick the lucky ones and inflate every number. Records cover games seen from each server's ladder players since the filter was added, across patches, and are dropped after 60 days without a game. Games are stored by server, rank and group: 0 under 5 games, else 10 + 4 × (games step − 1) + win band (10 to 29). Groups 1 to 6 are the older grading (10/25/50 games, 55% wins), stored until 2026-12-20; a filter uses an older group only when all its players qualify, so the old choices lose nothing, while 5+, 100+, 50% and 60% count only games saved since. Games from before the filter existed have group 0. `player_records` is one compressed row per server, saved with the totals. Timelines also go to matches with experienced players until each champion has 300 of their builds per server and patch. Pick rates under a filter are shares of those players' games. Rolling the code back hides the games stored with a group.

### Storage
`summaries` has one row per server and patch, for the champion list. The numbers only champion pages rank (`RANKED_METRICS`) are kept apart in it, with their own game counts and without player groups, and start with the games saved after they were added. Rolling the code back drops them.

`champ_packed` has one row per patch and champion: gzip-compressed JSON, kept as base64 text because D1 sends binary values as lists of numbers (about 3.6 characters a byte instead of 1.33). Within a role, each detail key is stored once with a flat list of `[cell, games, wins]`, where a cell is one server, rank and player group, so every page still filters by all three. Item paths are a tree. The sample patch takes 1.9 MB in 173 rows; a row per server took 12.4 MB in 1,038. The 3-minute windows (`rt`, 60 numbers per cell) grew the sample's newest patch from 7.3 to 11.1 MB (largest row 148 to 196 KB, against D1's 2 MB per value), measured 2026-12-06. Level times for every role (`lm`) grew it from 11.9 to 13.0 MB (largest row 220 to 229 KB), measured 2026-12-23. Spells, max orders and skill levels per build (`bs`, `bx`, `bl`) grew it to 15.0 MB (largest row 270 KB), measured 2026-12-28; the number of row writes doesn't change.

`champ_data` is that older layout. The first start after `migrations/0003_champ_packed.sql` copies it over, 30 champions per tick (two sample patches: 12 ticks, about 100 seconds, 0.2 seconds of work each), and crawls nothing until that's done; pages read `champ_data` meanwhile. The previous version may keep saving during the copy: the last step then starts over. Once `meta.champ_layout` is set, a trigger refuses saves to `champ_data`, so a late one can't lose games. `champ_data` itself is left as it was. Rolling the code back therefore also needs `DELETE FROM meta WHERE key = 'champ_layout'`; games collected since the move are then missing, because they are already marked as counted.

### Free-tier budget
- **Riot:** limits are per region, so the crawler spends up to `RIOT_CALLS_PER_2MIN` (80 of a dev or personal key's 100) in each of four regions at once: up to 160 calls a minute, minus ladder and player visits. The rest is left for player lookups.
- **D1:** matches are added up in memory and all servers are saved together every `FLUSH_MINUTES`. A save is one write per champion played plus three per server (191 for six servers), whether it covers 10 matches or 10,000: about 9k of the free 100k row writes a day at 30 minutes, 53k at 5. Totals and progress are saved in one transaction, so a restart refetches at most that window and never double-counts.
- **CPU and memory:** a full save (read, decompress, merge, compress, write) takes 1.2 to 2 seconds, measured in the local Workers runtime with every champion played on all six servers, against a limit of 30 seconds. It adds under 20 MB, of which about 2 MB is kept, against 128 MB.
- **Durable Object:** one object, always in memory: about 11,000 of the free 13,000 GB-s a day, and 10,800 of the free 100,000 requests.
- On a 429 the crawler backs off from that region for as long as Riot's `Retry-After` header says.
- The `#/crawler` page shows what the crawler holds in memory: each server's queue, players due a visit, waiting timelines, unsaved matches, Riot calls per region and the last 40 things it did. It reads `/api/crawler`, which asks the Durable Object at most once every 10 seconds per Worker instance (the page polls every 10 seconds while visible), so watching it adds at most about 8,600 Durable Object requests a day. It shows champions and servers, never player ids.
- When no server has saved a match for 2 hours, whatever the cause, the site shows a banner and `/api/status` reports `stalled`.
- If Riot rejects the key, the crawler pauses for an hour at a time, the site shows a banner and `/api/status` reports `key_rejected`. Replacing the key (`npx wrangler secret put RIOT_API_KEY`) resumes it within a minute. Dev keys expire every 24 hours, so round-the-clock crawling needs a personal or production key.
- A match Riot keeps failing to return is retried 5 times, then skipped.
- With a production key, raise `RIOT_CALLS_PER_2MIN`; past ~45 calls per tick, Workers Paid ($5/mo) lifts the request limit.

## Abilities and calculator

`public/data/` holds champion stats, ability texts and formulas, items, runes and monsters, built by `npm run game-data` from CommunityDragon's copy of the game files and Riot's Data Dragon. It stops without writing when too few numbers can be read. `.github/workflows/game-data.yml` runs it daily and opens a pull request listing what changed; nothing is published until that's merged.

| File | |
| --- | --- |
| `public/engine.js` | Formulas, champion stats, resistances, and playing a combo on a target. No page code. |
| `public/effects.js` | What items and runes do beyond their stats. Numbers come from the data; only the logic is written here. |
| `public/labels.js` | Corrections to what's read from ability wording (hits, per cast or per attack, stacks from the combo), abilities held for a while, and stat changes abilities give. |
| `public/abilities.js`, `public/calculator.js` | Ability texts, and the `#/calculator` page. Loaded only when needed. |
| `test/rule-texts.txt` | The wording every item and rune rule was written for. When a patch changes one, the tests fail: check the rule, then `npx vitest run test/engine.test.ts -u`. |

All of it runs in the browser from static files, so it uses none of the Worker's budgets. Numbers haven't been compared with the game yet (TODO.md).

## Run locally

```bash
npm install
npx wrangler d1 migrations apply rift-stats --local
npm run sample   # fake champion stats so pages have something to show (sample:old fills the older layout)
npm run dev      # http://localhost:8787
```

With no API key the site runs in **sample mode**: player lookups return made-up data and the crawler stays off.

To see real champion stats and builds without a key, run `npm run dev:live` instead: champion lists, champion pages and InvadeOrNot copy their numbers from the live site (`LIVE_DATA`), while player lookups stay made up. Nothing is written to the live database; each copy is one request to the live site, cached 5 minutes.

To use real data, copy `.dev.vars.example` to `.dev.vars` and paste your key from <https://developer.riotgames.com>. Dev keys expire every 24 hours.

While `npm run dev` is running, start the crawler with:

```bash
curl "http://localhost:8787/__scheduled?cron=*+*+*+*+*"
```

To try the move from the older layout on a local copy, run `npm run sample:old`, then `npx wrangler dev --test-scheduled --var RIOT_API_KEY:test --var CRAWL_PLATFORMS:none` and the same `curl`. The crawler copies the rows and, with no servers to crawl, never calls Riot.

> **Windows:** if local D1 commands fail with "internal error", the project path is probably too long (Windows' 260-character limit). Move the project to a shorter path, or add `--persist-to C:/rs-state` to the `wrangler d1` and `wrangler dev` commands.

## Tests

```bash
npm test          # unit tests plus a crawler test against in-memory SQLite and a fake Riot API
npm run typecheck
```

`test/pages.test.ts` runs `public/app.js` against the real API code in a small test browser (`test/dom.ts`), which fails on broken HTML instead of repairing it. It checks errors, text and structure, not how pages look.

## Deploy (free)

```bash
npx wrangler login
npx wrangler d1 create rift-stats      # paste the printed database_id into wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put RIOT_API_KEY
npm run deploy
```

The site goes live at `https://rift-stats.<your-subdomain>.workers.dev`, and the crawler starts on the next minute. Check progress at `/api/status`, or watch it live at `#/crawler`.

### Deploy on push

Cloudflare Workers Builds watches `main`: every push runs the checks, applies new migrations and deploys. A failed check or migration stops the deploy. To set it up, open the Worker in the Cloudflare dashboard, go to Settings → Builds, connect this repository and use:

- Production branch: `main`, with builds for other branches off
- Build command: `npm run check`
- Deploy command: `npm run deploy:ci`
- Build watch paths, exclude: `*.md`, `test/*`
- API token: create a new one (it needs D1 Edit for migrations, which the generated token includes)

A deploy restarts the crawler, which refetches matches it hadn't saved yet (up to `FLUSH_MINUTES` worth). Secrets such as `RIOT_API_KEY` stay on the Worker and are not part of a deploy.

Before going public, register your product on the Riot developer portal and apply for a production key. Keep the Riot disclaimer in the footer.

## Ideas for next steps
- Personal analytics on the player page: lane-phase gold and CS differences, champion pool trends.
