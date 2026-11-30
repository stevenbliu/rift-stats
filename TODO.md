# TODO

Scheduled sessions take the first unchecked item under **Queue**, one per run. Reorder or edit freely.

## Queue
- [ ] **Store each champion once per patch, keeping both filters.** (Branch: `todo/storage`)
  - Layout: one row per (patch, champion), gzip-compressed JSON. Per role: each detail key (item, rune, matchup, clear, path...) stored once with a flat list of `[cell, games, wins]`, where a cell is a server and rank. Item paths are a tree, so shared starts are stored once. Basic numbers and metrics stay per cell.
  - **Rank and server filters must keep working for everything, including builds.** API responses must not change; compare them against the old layout over the sample data for every filter combination.
  - Measured on the sample patch (173 champions, 6 servers, 1,038 rows): 11.8 MB now, about 1.4 MB this way, 173 row writes per full save.
  - Saves: all servers together in one transaction, with their progress, so a restart still never double-counts. Measure CPU and memory for a full save (read, decompress, merge, compress) and write them down, then propose how often to save (target about 5 minutes; free plan, 100k row writes a day). Don't change `FLUSH_MINUTES` without those numbers. Also check the size of binding compressed values in D1.
  - Rare-path limits (`KEEP`) are per server and rank today. Choose shared limits that don't drop small servers' paths, and explain the choice.
  - Migration: a new table, filled from `champ_data`, testable on a local copy. It must work while the old crawler may still save, and go live with the code. Leave `champ_data` in place. **Do not touch the live database; going live is done together with Steven.**
  - Done when: tests cover conversion, merging, filters and a restart around a save; the sample site looks the same; README's storage and free-tier sections are updated. If it doesn't fit in one run, commit and record what's left.
- [ ] **Page tests.** Render home (table and map), a champion page (jungle and non-jungle, with data, with no data, and with old data that lacks runes, paths and clears) and a player page in the test run, and fail on any error. Also run a syntax check of `public/app.js` in `npm run check`. (Branch: `todo/page-tests`)
- [ ] **Prioritize timelines by need.** Spend them on matches whose champions have the least item-order data, and go above `TIMELINE_SHARE` when a region has calls left over. New matches still come first. (Branch: `todo/timeline-priority`)
- [ ] **Show sample sizes in builds.** Show game counts on item tree branches, rune rows and skill orders, and mark results from fewer than about 20 games as early data instead of showing bold 100% win rates. (Branch: `todo/build-samples`)
- [ ] **Section links on champion pages.** A sticky menu (Build, Matchups, Jungle, Performance, Damage) that highlights the current section; works on phones; Jungle only for junglers. (Branch: `todo/section-links`)
- [ ] **Full matchup list.** Every opponent in the role with win rate and games, searchable and sortable, next to the best and worst eight. Builds by opponent come later. (Branch: `todo/matchups`)
- [ ] **Warn when collection stalls for any reason.** Show the site banner when the crawler hasn't saved a match for 2 hours, whatever the cause (today it only covers a rejected key). Saves happen every 30 minutes per server, so shorter gaps are normal. Include a test. (Branch: `todo/stall-warning`)
- [ ] **Check the player page and phone layout in light mode.** Only home and a champion page were checked in light mode, on desktop. Fix what looks wrong. (Branch: `todo/light-mode`)
- [ ] **Role rankings for the remaining metrics.** Jungle, CS at 10 and some damage tiles have no "#3 of 58" line, because the champion list leaves those metrics out. Add them if the larger summary rows stay cheap to read; write down the size before and after. (Branch: `todo/role-rankings`)

## Needs Steven
- Narrow the Cloudflare build token (My Profile → API Tokens → rift-stats Workers Builds).
- Choose how collection alerts should reach you (email, Discord or phone).
- Compare a few first-clear times with replays: blue-buff starts measure about 9 seconds faster than red, which may be a measuring error.
- Go live with the storage change (`todo/storage`) once it is built: review the CPU numbers, run the migration, deploy.
- Decide whether to delete the unused tables (champ_stats, patch_totals, players, pending_matches, matches).
