# TODO

Scheduled sessions take the first unchecked item under **Queue**, one per run. Reorder or edit freely.

## Queue
- [ ] **Check the new visit rule after deploy.** A day in: share of visits that find nothing (was ~72%), games per hour per server, Diamond's share of games, largest `champ_packed` row; add a rank weight if Diamond crowds out Master+.
- [x] **Prioritize timelines by need.** Spend them on matches whose champions have the least item-order data, and go above `TIMELINE_SHARE` when a region has calls left over. New matches still come first. (Branch: `todo/timeline-priority`)
- [ ] **Merge the finished scheduled work.** `todo/role-rankings` holds three finished items stacked on each other: game counts in builds (34b39f6), the full matchup list (4c9ff68, superseded on 2026-12-19 by the matchup list on `todo/text-colors`: keep that one) and role rankings (8ea696e). None of it is on `main` or `todo/text-colors` yet. Merge it, run the checks, look at it in the preview, then tick the three items below.
- [ ] **Show sample sizes in builds.** Win rates from under 20 games are already outlined and grey; also show game counts without hovering on item tree branches, tree pairs and skill orders. (Branch: `todo/build-samples`)
- [x] **Warn when collection stalls for any reason.** Banner and `/api/status` `stalled` after 2 hours without a saved match on any server. One stalled server among several does not show. (Branch: `todo/stall-warning`, on top of `todo/calculator`)
- [ ] **Check the player page and phone layout in light mode.** Only home and a champion page were checked in light mode, on desktop. Fix what looks wrong. (Branch: `todo/light-mode`)
- [x] **Role rankings for the remaining metrics.** Jungle tiles, CS at 10 and the damage, mitigation, healing and crowd control lines say "#3 of 58", from a separate record in each summary. On the sample patch a summary row grows from 323 to 365 KB (+13%); the champion list is an estimated 51 KB compressed instead of 36 KB (225 instead of 259 KB uncompressed), made from a live response with invented values. No extra row writes. Ranks count only games saved after it goes live, need 20 of them, and aren't shown with a player filter. Not checked visually. (Branch: `todo/role-rankings`, on top of `todo/matchups`)

### InvadeOrNot: jungler 1v1s (design: docs/DUELS.md)
- [ ] **More arrive-with toggles** (next: one that changes a fight; roots do nothing yet, so Zyra's E from range only saves a 0.25 s cast; Elise's Cocoon from range changes nothing yet, see DUELS.md; Elise's Spiderlings stored, Kha'Zix's evolved E only adds range; Lee's Q1, Graves' Grit, Viego's W, Talon's Rake, Qiyana's Q, Jarvan's flag, Hecarim's Rampage, Nocturne's Blades, Nidalee's javelin, Yi's Double Strike, Xin's Determination, Diana's Moonsilver, Sejuani's Frost Armor, Nunu's rolled snowball, Sion's and Vi's charged Q, Fiddlesticks' Crowstorm from afar, Rek'Sai's Full Fury, Zac's Slingshot from afar, Ekko's Sphere placed, Lillia's Swirlseed lobbed, Wukong's Stone Skin, Jayce's gated Shock Blast, Aatrox's Q edges, Cho'Gath's Rupture from range, Skarner's Open ground, Karthus' Requiem from afar, Taliyah's Worked Ground, Ambessa's Sweep middle, Sylas' Petricite charged, Naafiri's Q from range are in; Vi's, Ekko's and Skarner's every-3rd counts sit on the target or a cast); done when one more is on the page with a test.
- [ ] **Measure Naafiri's Q from range on live data** (`COND=qrange duel-gaps.mjs 0 Naafiri`); done when the gap change is in DUELS.md.
- [ ] **Naafiri's recast waits until she is hurt** (its heal is wasted at full health when an order casts it first); done when a test shows the recast held or the rule justified in DUELS.md.
- [ ] **Why Skarner loses to Lee Sin** (1-3% of fights vs 56% of games, every level B, pinned or not); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Lillia still loses to Wukong and Lee Sin** (23-29% of fights vs 52-57% of games with W's center hit on; Prance's speed, her kiting?); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Other passives applied by abilities** (`PROCS`: Lillia only; e.g. Brand's Blaze); done when the junglers' passives are checked, with a test per fix.
- [ ] **Ekko walks into his sphere at the best moment** (now at once: the shield runs out during its own stun, so Sphere placed reads worse); done when a test shows the detonation timed or the rule justified in DUELS.md.
- [ ] **Other delayed effects** (`DELAYS`: Ekko's W and Cho'Gath's Q; check the junglers' texts for "after a delay", e.g. Lillia's R, Ivern's and Zyra's); done when each found is timed with a test.
- [ ] **Cho'Gath's Q slow** (60% for 1.5 s after the knock-up; slows aren't modeled); done when a slow changes a fight with a test, or the rule is in DUELS.md.
- [ ] **Why Zac loses to Lee Sin, Viego and Jarvan IV** (9-16% of fights vs 49-58% of games; Cell Division's goo heals and revive?); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Overlapping crowd control is wasted** (Zac's charged E then Q: the 1 s knock-up and Q's overlap, so the toggle reads worse than off); done when a test shows whether the order or the overlap rule is wrong.
- [ ] **Rek'Sai burrows again mid-fight** (now surfaces once; Burrow 4 s cooldown, knock-up once per 10-6 s); done when a second Un-burrow is timed with a test.
- [ ] **Why Rek'Sai beats Rengar and Graves** (64% and 61% of fights vs 45-47% of games since she arrives burrowed); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Sion wins too many fights** (RMS gap 28.9: Lillia 100% of fights vs 43% of games, Hecarim 86 vs 46, Qiyana 81 vs 51); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Vi loses to Wukong and Lee Sin** (17% and 24% of fights vs 48-49% of games since her Q counts its minimum only); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Sejuani wins too many fights** (RMS gap 31.9: Qiyana and Talon 91% of fights vs 44-45% of games, Graves 94% vs 63%); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Xin Zhao loses to Lee Sin** (27-29% of fights vs 51% of games); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Diana loses to Lee Sin** (17-21% of fights vs 47% of games, every level B at an even start); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Nidalee beats Hecarim** (74% of fights vs 51% of games, every level at an even start); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Nocturne beats Jayce and Hecarim** (74% and 63% of fights vs 50% and 45% of games since Umbra Blades); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Other passives on a cooldown that attacks shorten** (`cool`: Umbra Blades only); done when the junglers' passives are checked for it, with a test per fix.
- [ ] **Aatrox's Deathbringer Stance cooldown cut by hits** (2 s per hit, 4 s per Q edge; now 22-10 s untouched); done when timed with a test.
- [ ] **Why Master Yi beats Hecarim, Talon and Kha'Zix** (69-81% of fights vs 46-49% of games); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Talon loses to Lee Sin, Jarvan IV and Viego** (36-41% of fights vs 49-53% of games, with Rake thrown and melee Q); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Kill-only effects in other junglers' parts** (Talon's Q heal counted every cast until SET_UP); done when the junglers' texts are checked for "if this kills" parts, with a test per fix.
- [ ] **Wukong's Stone Skin in the fight** (a stack per hit he or his clone lands, 5 s, up to 5; now only the toggle's full stacks); done when stacks count from his hits with a test.
- [ ] **Jayce's gate once per its cooldown** (gated toggle boosts every Shock Blast; gate 16-10 s, Q 8 s); done when only the first in the gate's cooldown is gated, with a test.
- [ ] **Graves' Grit in the fight** (2 stacks per E toward a champion, 4 s, refreshed by hits; now only the Full Grit toggle); done when E's stacks count from its cast with a test.
- [ ] **Recast windows** (Lee's Q2 3 s, others; a reordered combo can recast late); done when a recast past its window is dropped, with a test.
- [ ] **A combo step still on cooldown wastes 0.25 s** (Kha'Zix's last Q before his evolved third R); done when a failing test shows it and it is fixed or justified.
- [ ] **Full Ferocity at 2 s makes Rengar worse than no toggle** (RMS 28.1 vs 19.0; Q ready 13.5); done when it is dropped or its `ago` justified in DUELS.md.
- [ ] **Shaco's box fires for 5 s** (one shot counted, in the fight and when set); done when the shots' count and spacing are found and tested.
- [ ] **Measure Shaco's Boxes set on live data** (`COND=boxes duel-gaps.mjs 0 Shaco`); done when the gap change is in DUELS.md.
- [ ] **Why Kha'Zix beats Talon and Hecarim** (70% and 59% of fights vs 47-48% of games since Unseen Threat; 70/67% with evolved Q); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Kayn's forms only from the level he can transform** (now counted from level 2; measured gaps +28-46 at low levels); done when a condition can start at a level, with a test.
- [ ] **Kayn's R bursts out on exit** (damage now lands on the cast; infest lasts up to 2.5 s, untargetable); done when a test times the hit.
- [ ] **Measure Evelynn's Demon Shade on live data** (`COND=shade duel-gaps.mjs 0 Evelynn`); done when the gap change is in DUELS.md.
- [ ] **Measure Bel'Veth's true form on live data** (`COND=trueform duel-gaps.mjs 0 Belveth`); done when the gap change is in DUELS.md.
- [ ] **True form with the ultimate down** (now dropped with R's rank; in game it outlasts R's cooldown); done when R down keeps the form with a test.
- [ ] **Measure Sylas' Petricite charged on live data** (`COND=charged duel-gaps.mjs 0 Sylas`); done when the gap change is in DUELS.md.
- [ ] **Measure Kindred's 4 Marks on live data** (`COND=marks duel-gaps.mjs 0 Kindred`); done when the gap change is in DUELS.md.
- [ ] **Why Wukong, Briar and Jarvan IV now win too many fights** (56-89%, 67-79%, 57-80% vs ~50% of games, after their timed buffs); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Buffs set off by attacks** (Vi W every 3rd hit, Sylas P, Diana P, Skarner Q, Ambessa P) and AD on a timer (Aatrox R); done when Vi W is timed with a test.
- [ ] **Best order per head start** (now picked once at an even start); done when a test shows a head start changing the pick, if timing allows.
- [ ] **Why Shyvana now wins too many fights** (54-79% vs 40-53% of games since dragon form; full fury bar assumed, E trail 2 s); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Karthus loses to Qiyana, Lee Sin and Kha'Zix** (23-40% of fights vs 51-60% of games, 29.2 RMS with Requiem's channel); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Taliyah loses to Lee Sin, Qiyana, Talon and Jarvan IV** (6-14% of fights vs 53-55% of games with her 5 rocks; her stones' stun, W's knock-up length?); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Ambessa loses to Lee Sin, Talon and Hecarim** (16-36% of fights vs 48-57% of games with full sweep edges; her passive's dash and attack range, E's shield?); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Why Karthus beats Taliyah** (100% of fights vs 59% of games); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Prey Drive's real length** (3 s assumed; Packmates' frenzy after a cast); done when found in the files or the wiki and the label uses it.
- [ ] **Why Lee Sin beats Qiyana, Jayce and Graves** (66-74% of fights vs 50-52% of games); done when the next cause is fixed or listed in DUELS.md.
- [ ] **Page test for the side card's gap list** (no sample jungler has a gap since Lee's Q2 grows); done when test/pages.test.ts shows one.
- [ ] **Briar E's charge** (up to 1 s, 35% damage reduction, heals, damage grows; now an uncharged release); done when held with a test.
- [ ] **Cast times for Diana, Vi, Warwick, Nidalee and Kindred** (wiki infoboxes); done when listed with a test.
- [ ] **Elise's spider form attacks** (passive's magic damage and heal are off in LABELS; she wins 6-34% of fights vs 47-60% of games even with Spiderlings); done when they count in spider form only, with a test.
- [ ] **Pets the other side can kill** (Elise's Spiderlings live until she swaps back; 80+ health, area damage kills them); done when their health is read and a test shows one dying, or the rule justified in DUELS.md.
- [ ] **Item and rune gaps on the side card** (`gapsOf` in effects.js, pets and Smite left out as duels model them); done when a test shows one.

### Code health
- [ ] **Split `public/app.js` into one module per page** (champion, builds, lists), loaded on demand like the calculator and crawler. Done when `app.js` keeps only routing and shared helpers and `npm run check` passes.

### Stats over time
- [ ] **Gold, damage, CS and XP curves vs the role average.** Record per-minute frames from timelines (small per-champion rows, 1-minute steps, page can group to 5), chart "+120 gold over average" by minute instead of raw per-minute numbers. Done when the champion page shows the curves and the row writes fit the free tier.

### Damage calculator
Built on branch `todo/calculator` (on top of `todo/champion-page`), first version live since 2026-11-30: game data, abilities on the champion page, engine, item and rune effects, calculator page, daily update. What was checked off on 2026-12-01 was pushed to `main` on 2026-12-02 (d1b5a7f) but isn't live until that build runs (see "Waiting for a deploy").
- [ ] **Check against the game.** None of it has been compared with the practice tool. Record numbers for a few champions, items and targets, and turn them into tests. First: monster armor and magic resist (dragons and Baron all say 34/32, which looks like a placeholder; monsters also grow during a game, and the page shows starting values), the attack speed cap (3), lethality as flat penetration at every level, and whether damage increases multiply or add up.
- [x] **Correct ability parts by hand.** Every champion's parts were read through on 2026-12-01: about 90 champions are labelled in `public/labels.js`, and the reader itself handles other forms, ranges, next attacks and sentences about minions. Checked against the texts, not in the game.
- [x] **Stacks from the combo.** Kalista E spears (her Q adds one), Twitch E, Gwen Q and Kai'Sa's plasma count what the combo put on the target before; a typed number overrides it. Riven's Q gives three passive charges. Not checked visually.
- [ ] Still a plain default: Rumble and Viktor R seconds, Twitch W's and Kai'Sa W's stacks. Stacks always start at zero, and Twitch's poison counts 6 seconds per attack rather than building up.
- [x] **Attacks that deal different damage.** Any part can be set to "instead of attack damage"; Jinx's rockets are labelled so, off until you set the count to 1. Crits multiply it like a normal attack.
- [x] Ashe Q (off until set to 1), Azir W (counts as an ability: no crits, on-hits only if ticked), Graves (four bullets, six on a crit), Sylas and Galio passives. Not certain: whether Azir's soldiers apply on-hits, and Ashe's own crit rule with "always" or "never".
- [x] **Stat changes by hand.** "Extra buffs and debuffs" adds stats, target reductions and a damage change; saved in the link. Not checked visually.
- [x] **Stat changes from abilities.** `BUFFS` in `public/labels.js` lists about 80 champions' attack speed, AD, AP, armor, magic resist and shreds, shown under the combo as "<champion>'s ability effects" (permanent ones on). They count for the whole combo, except those marked `cast`, which start when that ability is used and last their seconds (only Garen's E so far). Stacks such as Garen's W resists are set there too. Checked against the texts, not in the game.
- [ ] **More "when cast" effects.** Mark the other shreds and timed buffs with `cast` in `BUFFS`: Jarvan IV Q, Kayle Q, Yorick E, Vi W, Evelynn W, Karthus W, Corki E, Kog'Maw Q and the attack speed buffs that only last a few seconds. Also allow `give` (stats on yourself) on a timer; only `take` is timed now.
- [ ] **Garen's E.** It counts 7 spins and the nearest enemy's 25% more. In the game the spins grow with bonus attack speed (and maybe level), and the ability text shows "?" for the count. Find the rule and use it.
- [ ] Not listed there: forms (Gnar, Jayce, Rell, K'Sante, Shyvana's dragon), Bel'Veth's stacks, Olaf's and Volibear's health- or hit-based attack speed, Udyr's awakened stances, Varus, Yuumi, Renata and Orianna on allies, Trundle's and Rell's stolen resistances on themselves, damage reductions, bonus-armor ignore (Yasuo). Effects that follow from them (a shred raising later hits only) are averaged over the combo.
- [ ] **Allies' and targets' effects.** A target's items count for stats only; no runes on the target, buffs from an ally (Lulu, Nami, Ardent on someone else), dragons and Baron have to be typed into "Extra buffs and debuffs".
- [ ] **Less text, more graphics.** The page reads like a wall of text. Show the combo, damage split and fight as visuals (icons, bars, a health timeline) and keep explanations behind hovers or folds.
- [ ] **Stats of both champions.** Show the target champion's stats next to your own, not only one line of health, armor and magic resist.
- [ ] **Show true damage** clearly in the totals, the split and each ability's row, next to physical and magic.
- [ ] **The target is an enemy or an ally champion.** Drop the dummy and monster as the main choices (or move them aside). An ally champion has its own items and runes, so Spirit Visage and the like change the healing and shields it gets.
- [ ] **Enemies' defensive abilities.** Let the target use its own shields, damage reduction and resist buffs (Garen W, Braum E, Malzahar's passive, Galio W and so on), on a toggle or when cast, and count them against your damage. Goes with "Allies' and targets' effects" below.
- [ ] **Level 18+.** Formulas past level 18 aren't known, so levels stop there.
- [x] **Missing effects.** Guinsoo's third hit and Dusk and Dawn's second one, Zeke's storm, Spirit Visage. Left, all marked on the page: Fiendhunter Bolts on attacks that would crit, Endless Hunger's haste (size not in the files), Shield Bash's share of a shield, Deathfire Touch's stronger burn. Not checked in the game.
- [x] **Compare two builds** side by side, and damage over time until the target dies (attacks and the combo's abilities on cooldown, up to 60 s; abilities with charges need their seconds typed in). Not checked visually.
- [x] Karma's and Kha'Zix's Q, W and E had no numbers and counted as nothing. The generator now stops when an ability's text has none, and the page says when an ability adds nothing.
- [x] **Abilities held or channelled in a fight** take their time in "until it dies": 13 champions, listed in `HELD` in `public/labels.js`, lengths from the ability texts. Not checked in the game or visually.
- [ ] Not held yet: Aurelion Sol Q, Jhin R and Xerath R (spacing of shots unknown), charge-up abilities, and damage over time that lets you act (Rumble Q, Fiddlesticks R after its channel). Combos still take every ability at once.

### Live since 2026-11-30 (branch `todo/champion-page`)
- [x] Builds by keystone and secondary runes, with item order, components and boots.
- [x] Player filter: 10, 25 or 50 games on the champion, and 55%+ wins, graded before each game. Records start empty: 10+ fills within days, 50+ takes weeks.
- [x] Stricter first clears: no shopping, fights, lane experience or jumps in level on the way, and a lone fastest time is ignored. Clears saved before this were only checked for kills and CS.
- [ ] After a day live: compare how many clears per match pass the new checks with before. If it drops a lot, the experience limit or the camp positions are too strict; they couldn't be tested on real timelines.

### Waiting for a deploy (`main` at d1b5a7f, branch `todo/text-colors`)
Pushed 2026-12-02 02:28 UTC, but Workers Builds left it "queued" and never built it; the live site still runs fc5f70f. Start the build from the Cloudflare dashboard (Workers & Pages → rift-stats), and check the Git connection there if it doesn't start.
- [x] Builds rows: shards instead of rune names (names on hover), game counts in item orders, and six stat columns per keystone (damage or healing, taken, KDA, gold, CS, game length; `km` in the stored rows).
- [x] Ability texts in the game's colors, with crowd control, keywords, stealth, speed and recasts styled. Checked on Akali and Garen only.
- [x] `#/crawler`: live crawler progress from the Durable Object's memory, linked in the header.
- [x] Overnight calculator work and the stall warning (merged from `todo/calculator` and `todo/stall-warning`).
- [ ] Once live: open `#/crawler` and check it shows the six servers, a moving feed and sensible counts (it has only run on made-up data). Check the champion page's Builds and an ability text on the real site.
- [ ] After a day live: per-keystone stats make each champion row about 41% bigger (5.2 → 7.3 MB per patch on sample data) and a save's re-encoding about 30% slower. Check a save's CPU time and that it stays under the limit.
- [ ] After a day live: check Durable Object requests in the Cloudflare dashboard. The crawler uses about 10.8k of the 100k a day; watching `#/crawler` adds at most about 8.6k a day per Worker instance.
- [ ] After a day with 6,000 Masters (from 3,000; on 2026-12-02 EUW, NA, EUNE and BR sat idle with everyone visited): check the `crawl_state` row sizes (0.53–0.60 MB before; expect about 1.1 MB, and a "crawl state too big" warning in the logs means the 1.5 MB guard dropped Masters), matches a day on the idle servers, and the Americas and Europe calls on `#/crawler`. KR is already at its full 80 calls, so it gains little.
- [ ] Stat columns only count games from 2026-12-02 on: rows with fewer than 10 games show "–" until enough come in.
- [ ] Builds rows show the role's most common shards on every row, because rune pages are recorded without shards. Record shards with each page if a row's own shards turn out to matter.

### Live since 2026-12-02 (branch `todo/spare-calls`, fc5f70f)
- [x] Timelines by need, and for every match when a region has nothing else to fetch; 3,000 Masters per server instead of 1,000 (all six servers were idle most of the day). Does the same as `todo/timeline-priority` but remembers 1,000 matches per server and keeps them across saves: when merging, keep this version of `src/crawler.ts`.
- [ ] After a day live: check that a save still takes little CPU, that each `crawl_state` row stays well under 2 MB (estimate: 0.7 MB), and that player lookups still get through while the crawler uses its full 80 calls.

## Needs Steven
- For the daily game data update: repository Settings → Actions → General → allow GitHub Actions to create pull requests. It starts once the workflow is on `main`.
- Start the stuck Workers build for d1b5a7f (see "Waiting for a deploy"). Claude couldn't retry it: the Cloudflare connector has no Workers Builds access, and an empty commit to retrigger it was blocked by the permission check.
- Remove the `rs-champ` entry from the main folder's `.claude/launch.json` when you no longer need the preview of the `champion-page` worktree.
- Narrow the Cloudflare build token (My Profile → API Tokens → rift-stats Workers Builds).
- Choose how collection alerts should reach you (email, Discord or phone).
- Compare a few first paths and component orders with replays once they're live: they have only been tested on made-up timelines.
- InvadeOrNot: should Lillia's "W center hit" toggle be on by default? Her RMS gap is 33.0 off, 17.3 on (DUELS.md, Passives that every ability applies).
- Compare a few first-clear times with replays: blue-buff starts measure about 9 seconds faster than red, which may be a measuring error.
- Save interval: the storage change went live on 2026-11-30 (saves still every 30 minutes). A live save used at most 1.4 s of CPU. Every 5 minutes would be about 53k row writes a day; decide after a day of live running, and then also whether to raise the 400-path limit.
- Decide whether to delete the unused tables (champ_stats, patch_totals, players, pending_matches, matches, and champ_data once the new storage has run for a few days).

## Notes
- Don't leave `wrangler tail` attached to the live Worker: the crawler restarted three times while it was in use on 2026-11-30, and a window without it collected normally. Likely cause, not proven.
- 2026-12-05: InvadeOrNot: Cho'Gath's Q erupts 1.127 s after its cast (`DELAYS`, wiki; Q and W 0.5 s casts) and a "Rupture from range" toggle, with tests; RMS gap 19.4 to 16.3, 20.2 with it on, off by default.
