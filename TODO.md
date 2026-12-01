# TODO

Scheduled sessions take the first unchecked item under **Queue**, one per run. Reorder or edit freely.

## Queue
- [x] **Prioritize timelines by need.** Spend them on matches whose champions have the least item-order data, and go above `TIMELINE_SHARE` when a region has calls left over. New matches still come first. (Branch: `todo/timeline-priority`)
- [ ] **Show sample sizes in builds.** Win rates from under 20 games are already outlined and grey; also show game counts without hovering on item tree branches, tree pairs and skill orders. (Branch: `todo/build-samples`)
- [ ] **Full matchup list.** Every opponent in the role with win rate and games, searchable and sortable, next to the best and worst eight. Builds by opponent come later. (Branch: `todo/matchups`)
- [ ] **Warn when collection stalls for any reason.** Show the site banner when the crawler hasn't saved a match for 2 hours, whatever the cause (today it only covers a rejected key). Saves happen every 30 minutes per server, so shorter gaps are normal. Include a test. (Branch: `todo/stall-warning`)
- [ ] **Check the player page and phone layout in light mode.** Only home and a champion page were checked in light mode, on desktop. Fix what looks wrong. (Branch: `todo/light-mode`)
- [ ] **Role rankings for the remaining metrics.** Jungle, CS at 10 and some damage tiles have no "#3 of 58" line, because the champion list leaves those metrics out. Add them if the larger summary rows stay cheap to read; write down the size before and after. (Branch: `todo/role-rankings`)

### Damage calculator
Built on branch `todo/calculator` (on top of `todo/champion-page`), waiting for a deploy: game data, abilities on the champion page, engine, item and rune effects, calculator page, daily update.
- [ ] **Check against the game.** None of it has been compared with the practice tool. Record numbers for a few champions, items and targets, and turn them into tests. First: monster armor and magic resist (dragons and Baron all say 34/32, which looks like a placeholder; monsters also grow during a game, and the page shows starting values), the attack speed cap (3), lethality as flat penetration at every level, and whether damage increases multiply or add up.
- [ ] **Correct ability parts by hand.** How often a part hits, and whether per cast or per attack, is guessed from the wording; `public/labels.js` corrects about 15 champions. Most-played champions first.
- [ ] **Attacks that deal different damage** (Jinx's rockets and similar) are off by default; turning one on adds it on top of the normal attack. It should replace it.
- [ ] **Stat changes from abilities** (attack speed, AD, armor, shreds such as Jinx's passive or Nasus E) aren't applied.
- [ ] **Allies' and targets' effects.** A target's items count for stats only; no runes on the target, no buffs from an ally (Lulu, Nami, Ardent on someone else), no dragon or Baron buffs.
- [ ] **Level 18+.** Formulas past level 18 aren't known, so levels stop there.
- [ ] **Missing effects.** Guinsoo's third hit, Bastion-type repeated on-hits, Endless Hunger's haste, Stormrazor-type storms and the others the page lists under "What's not included".
- [ ] **Compare two builds** side by side, and damage over time (per second against a target until it dies).

### Waiting for a deploy (branch `todo/champion-page`)
- [x] Builds by keystone and secondary runes, with item order, components and boots.
- [x] Player filter: 10, 25 or 50 games on the champion, and 55%+ wins, graded before each game. Records start empty: 10+ fills within days, 50+ takes weeks.
- [x] Stricter first clears: no shopping, fights, lane experience or jumps in level on the way, and a lone fastest time is ignored. Clears saved before this were only checked for kills and CS.
- [ ] After a day live: compare how many clears per match pass the new checks with before. If it drops a lot, the experience limit or the camp positions are too strict; they couldn't be tested on real timelines.

### Waiting for a deploy (branch `todo/spare-calls`)
- [x] Timelines by need, and for every match when a region has nothing else to fetch; 3,000 Masters per server instead of 1,000 (all six servers were idle most of the day). Does the same as `todo/timeline-priority` but remembers 1,000 matches per server and keeps them across saves: when merging, keep this version of `src/crawler.ts`.
- [ ] After a day live: check that a save still takes little CPU, that each `crawl_state` row stays well under 2 MB (estimate: 0.7 MB), and that player lookups still get through while the crawler uses its full 80 calls.

## Needs Steven
- For the daily game data update: repository Settings → Actions → General → allow GitHub Actions to create pull requests. It starts once the workflow is on `main`.
- Narrow the Cloudflare build token (My Profile → API Tokens → rift-stats Workers Builds).
- Choose how collection alerts should reach you (email, Discord or phone).
- Compare a few first paths and component orders with replays once they're live: they have only been tested on made-up timelines.
- Compare a few first-clear times with replays: blue-buff starts measure about 9 seconds faster than red, which may be a measuring error.
- Save interval: the storage change went live on 2026-11-30 (saves still every 30 minutes). A live save used at most 1.4 s of CPU. Every 5 minutes would be about 53k row writes a day; decide after a day of live running, and then also whether to raise the 400-path limit.
- Decide whether to delete the unused tables (champ_stats, patch_totals, players, pending_matches, matches, and champ_data once the new storage has run for a few days).

## Notes
- Don't leave `wrangler tail` attached to the live Worker: the crawler restarted three times while it was in use on 2026-11-30, and a window without it collected normally. Likely cause, not proven.
