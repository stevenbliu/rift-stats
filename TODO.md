# TODO

Scheduled sessions take the first unchecked item under **Queue**, one per run. Reorder or edit freely.

## Queue
- [ ] **Keep unsaved matches through a deploy.** A deploy restarts the crawler and loses up to 30 minutes of collected data. Checkpoint what's unsaved (totals, queue, seen ids) to the Durable Object's own storage about once a minute and load it on start, staying inside the free limits (100k DO row writes a day, 2 MB per value, so split or compress). A checkpoint must never be counted twice: tie it to the server's last D1 save and drop it if that save is newer. Test a restart before, during and after a save. (Branch: `todo/checkpoint`)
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
- Database storage: choose the approach (compress rows; merge servers for older patches).
- Decide whether to delete the unused tables (champ_stats, patch_totals, players, pending_matches, matches).
