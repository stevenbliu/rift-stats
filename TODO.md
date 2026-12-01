# TODO

Scheduled sessions take the first unchecked item under **Queue**, one per run. Reorder or edit freely.

## Queue
- [ ] **Prioritize timelines by need.** Spend them on matches whose champions have the least item-order data, and go above `TIMELINE_SHARE` when a region has calls left over. New matches still come first. (Branch: `todo/timeline-priority`)
- [ ] **Show sample sizes in builds.** Win rates from under 20 games are already outlined and grey; also show game counts without hovering on item tree branches, tree pairs and skill orders. (Branch: `todo/build-samples`)
- [ ] **Full matchup list.** Every opponent in the role with win rate and games, searchable and sortable, next to the best and worst eight. Builds by opponent come later. (Branch: `todo/matchups`)
- [ ] **Warn when collection stalls for any reason.** Show the site banner when the crawler hasn't saved a match for 2 hours, whatever the cause (today it only covers a rejected key). Saves happen every 30 minutes per server, so shorter gaps are normal. Include a test. (Branch: `todo/stall-warning`)
- [ ] **Check the player page and phone layout in light mode.** Only home and a champion page were checked in light mode, on desktop. Fix what looks wrong. (Branch: `todo/light-mode`)
- [ ] **Role rankings for the remaining metrics.** Jungle, CS at 10 and some damage tiles have no "#3 of 58" line, because the champion list leaves those metrics out. Add them if the larger summary rows stay cheap to read; write down the size before and after. (Branch: `todo/role-rankings`)

### Damage calculator (branch `todo/calculator`; being built in order)
- [ ] **Game data.** `scripts/game-data.mjs` writes `public/data/` from CommunityDragon's game files and Data Dragon: champion stats, every ability's text and formulas, items, runes, monsters. Never a partial write: it stops when coverage drops.
- [ ] **Abilities on the champion page.** Text and formulas for passive, Q, W, E, R in the banner.
- [ ] **Engine.** Stats from level, items, runes and shards; formulas; armor, magic resist and penetration in the right order; crits, ability haste, healing and shielding. Pure functions with known-answer tests.
- [ ] **Effects.** Items, keystones and runes: on-hits, Spellblade, Shojin-type boosts, shreds, burns, executes, shields. Each has a control where it depends on the situation, and says so when it isn't modeled.
- [ ] **Ability labels.** Hits, on-hit, area, damage over time per ability. Start with what tooltips say, then correct by hand, most-played champions first.
- [ ] **Page.** Builder, targets (champion, dummy, ally, minion, camps, dragons, Baron), combos with a breakdown by source, shareable link, "Open in calculator" from a champion's most common build.
- [ ] **Daily update.** GitHub Action: rebuild when the game version changes, list changed numbers and the rules they touch, open a pull request.
- [ ] **Check against the game.** Practice-tool numbers for a set of champions, items and monsters; monster values first (Baron's armor looks like a placeholder).

### Waiting for a deploy (branch `todo/champion-page`)
- [x] Builds by keystone and secondary runes, with item order, components and boots.
- [x] Player filter: 10, 25 or 50 games on the champion, and 55%+ wins, graded before each game. Records start empty: 10+ fills within days, 50+ takes weeks.
- [x] Stricter first clears: no shopping, fights, lane experience or jumps in level on the way, and a lone fastest time is ignored. Clears saved before this were only checked for kills and CS.
- [ ] After a day live: compare how many clears per match pass the new checks with before. If it drops a lot, the experience limit or the camp positions are too strict; they couldn't be tested on real timelines.

## Needs Steven
- Narrow the Cloudflare build token (My Profile → API Tokens → rift-stats Workers Builds).
- Choose how collection alerts should reach you (email, Discord or phone).
- Compare a few first paths and component orders with replays once they're live: they have only been tested on made-up timelines.
- Compare a few first-clear times with replays: blue-buff starts measure about 9 seconds faster than red, which may be a measuring error.
- Save interval: the storage change went live on 2026-11-30 (saves still every 30 minutes). A live save used at most 1.4 s of CPU. Every 5 minutes would be about 53k row writes a day; decide after a day of live running, and then also whether to raise the 400-path limit.
- Decide whether to delete the unused tables (champ_stats, patch_totals, players, pending_matches, matches, and champ_data once the new storage has run for a few days).

## Notes
- Don't leave `wrangler tail` attached to the live Worker: the crawler restarted three times while it was in use on 2026-11-30, and a window without it collected normally. Likely cause, not proven.
