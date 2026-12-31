# InvadeOrNot: jungler 1v1s

Should you invade? Who wins a fight between two junglers at each level, played well by both, and by how much health.
An estimate built from popular jungle builds and the calculator's engine, not a promise. Junglers only: one pool of
about 45 champions, one role's builds, and the question junglers ask most (invade, contest a camp, fight at the scuttle).

## The answer it gives

For a pair of junglers (A against B), one table per ultimate state:

| Level | B can answer after 0 s | 2 s | 5 s | 7 s | A answers late (B starts) 2 s | 5 s |
|---|---|---|---|---|---|---|
| 3 | B by 140 | A by 20 | A by 310 | A by 480 | B by 390 | B by 620 |
| 6 | ... | | | | | |

- **Cell:** the winner and the health they have left: "A by 20" (close), "A by 480" (clear). Colored by who wins; the closer
  to 0, the paler. A draw (both die, or neither within the time limit) says so.
- **Columns:** head start. "B can answer after 5 s": A starts, and B can't attack or cast for 5 seconds (caught out,
  stunned before the fight, walking up). 0 s is both starting together, with a short reaction delay for the one hit first.
  The mirror columns are B starting.
- **Rows:** levels 1 to 18, or the levels that change things (1, 2, 3, 6, 9, 11, 13, 16, 18) with the rest on demand.
- **Ultimates:** four tables or a switch: both have R, only A, only B, neither. Before level 6 there's one table.
- **Headline:** per level, the smallest head start A needs to win, and the same for B: "A wins if B can't answer for 2 s
  at level 6; B wins from even at level 11".
- A yes or no where it's clear (a margin far from 0, and the same with small changes to the build); a margin otherwise.
  No win percentage until the estimates are checked against real lane results.

## Built (2026-12-03)

- **Page:** `#/invade?a=LeeSin&b=JarvanIV&u=0&c=6:0` ([public/invade.js](../public/invade.js)). Pick two junglers; a table of
  levels 2, 3, 4, 6, 8, 9, 11, 13, 16, 18 by head start (B 5/3/1 s first, even, A 1/3/5 s first); four ultimate states;
  a headline per side; the chosen cell's builds, combos and both health lines over the fight with crowd control marked.
- **One pair at a time, in the browser:** both champions' jungle rows from `/api/champion`, then 10 levels x 7 head starts
  x the chosen ultimate state = 70 fights. Each side's own fight is simulated once per level and reused for every head
  start, so a page is 20 simulations plus merging. Nothing new is stored or computed on the server.
- **How the merge works** ([public/duel.js](../public/duel.js)): `simulate()` plays each side's combo and then its fight
  against the other at full health (`opening`, `endless`), giving events on its own clock: hits, heals (life steal and
  omnivamp per hit), shields, and crowd control at each cast. The events of both sides are then played in time order. A
  hit takes shields first, then health. Crowd control that stops attacks and casts (stun, knock-up, suppress, charm, fear,
  taunt, sleep, pull) holds the other side: everything it does next waits until it can act. Tenacity shortens all but
  knock-ups, pulls and suppression. A head start is the same hold at the start. First death ends it; at 30 s the larger
  share of health left is ahead, shown with a dashed border.
- **Silences, roots, shield lengths:** each side plays two queues, attacks and casts. A stop holds both; a silence holds
  only the casts (their hits, heals, shields and crowd control), and attacks keep their times. Tenacity shortens
  silences. Roots and slows do nothing: both sides start in range. A shield lasts as long as its text says ("for X
  seconds" after `<shield>`), else 2.5 s, and is then gone, used or not; hits take the shield that ends first. Item and
  rune shields count 2.5 s. Silenced time shows as a faint bar in the health chart. Of the junglers, Fiddlesticks
  silences (E).
- **Crowd control lengths** come from the ability text ("for @X@ seconds" after the `<status>` tag); without one,
  displacements count 0.5 s and the rest 1 s, at most 2.5 s.
- **Combo steps and recasts:** an ability still on cooldown when the combo calls it again is a recast. `RECASTS` in
  labels.js lists the ones with damage of their own: Aatrox Q (x1.25, x1.5625), Evelynn Q (more spikes), Wukong R (a
  second spin), and parts that wait for the recast with their crowd control (Lee Sin Q2, Sylas E2, Nocturne R dash,
  Briar W bite, Ambessa Sundering Slam). Others only take a quarter second. After the combo, a cast is followed by its
  recasts right away.
- **Seen in tables:** a longer head start can lower the winner's margin by a few dozen health (Aatrox vs Lee Sin at 9 and
  11: +1 s 810, +3 s 793), because the held side's crowd control then lands at a different point of the other's combo.
- **Lee Sin vs Jarvan IV, Master+, live data:** Jarvan wins even fights at 2 to 4, Lee from 6 on; at 6 Lee wins by a few
  health from even and loses if Jarvan starts 3 s early. Head starts move margins the way they should (tested on three pairs).
- **Smite and pets** (numbers from the wiki, patch 26.12-26.16, and items.json): every side with a jungle pet has Smite.
  The pet's growth follows the minute (`PET_MINUTES`, an estimate): 15 treats at 4:30, when Unleashed Smite reaches
  champions, and fully grown (35 treats) at 11:00. Smite deals 40 true damage, any level, once at the start (the other
  charge is kept for camps); not held by silences. Grown Scorchclaw: the first damaging hit burns 5% of the target's
  maximum health as true damage, 1.25% a second for 4 s, and again on the first hit after the embers refill (100 at 6 a
  second, 16.7 s); assumed full at the start. The ticks keep going while the dealer is stunned. The slow does nothing.
  Grown Mosstomper: a 200-360 shield (200 to level 10, +20 a level after) up before the fight, lasting until broken.
  Gustwalker's speed does nothing in range. Pets 1105-1107 are the older 40-treat versions and read the same way.
- **Ignite and Flash** (wiki, patch 26.12): a side takes its role's most common spell pair (`sp`). Ignite deals 50 + 20
  a level true damage over 5 s (a fifth each second) and cuts the target's healing by 40% for those 5 s; cast once at
  the start, like Smite, and not held by silences. Better timing (with the target's heals, or to finish) is later work.
  Flash changes nothing: both start in range and every ability hits.
- **Not modeled, on the page (2026-12-04):** `GAPS` in labels.js lists, per jungler, ability effects the fight leaves
  out ([ability, short label]); `prepare()` keeps the passive's and learned abilities' rows as `gaps`, and the side card
  shows them under "Not modeled" (16 junglers so far, from the gaps found in this doc and TODO). Kept by hand: remove a
  row when its effect is modeled. Range, roots, slows and walking are left out for everyone and said in the table's note.
- **Not yet:** damage reduction from the
  target's abilities, missing-health damage against the other side's healing. In TODO.

## What each side has at a level

Decided by Steven (2026-12-04): numbers come from real stats wherever the site has them or can collect them
(timelines, match totals), not from predictions. A hand estimate is allowed only as a fallback until the data exists,
named here as an estimate, with the data that will replace it.

All from what the site already collects, per champion, role and patch, for the chosen rank and player filter.

- **Level to minute (built 2026-12-04):** when a jungler usually reaches each level (level 2 after the first camp, 3 after the second, about
  4 after a full clear). Measured from jungler timelines: the crawler records each level's first `LEVEL_UP` event, in
  seconds, as `lm` (level: [sum of seconds, games]; `levelTimes` in `src/clear.ts`, `addLevels` in `src/stats.ts`), on
  the same timelines it reads for clear times. The page takes the average once a level has 20 games and 90% of the
  row's timelines reach it (`levelMinutes` in `public/duel.js`, `LEVEL_REACH`); the average is over games that got there,
  so a level only some games reach looks early (quick games end first; stomps level fast). Past the last trusted level
  it uses the fixed table's gaps at the jungler's own pace there (measured / fixed time), never earlier than the level
  before. The table's level column shows the earlier side's time, both on hover, with "~" when either is the estimate.
- **Fixed table (`LEVEL_MINUTE`, corrected 2026-12-04):** 2 1:45, 3 2:18, 4 3:18, 5 4:42, 6 6:12, 7 7:36, 8 9:12,
  9 10:48, 10 12:30, 11 14:30, 12 16:30, 13 19:00, 14 22:00, 15 25:00, 16 27:30, 17 30:00, 18 33:00. The old table had
  18 at 25:00. Levels 13-18 from live Master+ (10 popular junglers, 2026-12-04): the share of jungle games reaching each
  level (from skill orders) against the share of games lasting at least t: 15 65.5% (games past 25:00: 64.9%), 16 52%
  (27:00), 17 37% (29:20), 18 23% (32:00); Lee Sin alone 16 28:24, 17 31:12, 18 34:06. Below level 13 most games reach
  every level, so that method can't place them; those are hand estimates (6 after about two clears). Effect on
  `duel-gaps.mjs 0` (48 pairs, builds bought at the later minutes): RMS gap 13.1 → 12.5 with levels equal, 15.0 → 13.5
  time-weighted. Timelines replace it per jungler once the crawler change is deployed (about 17 more keys per jungle row).
- **Gold at that minute (corrected 2026-12-04, `goldAt` in duel.js):** real gold from timelines: the crawler records
  each jungler's `totalGold` (starting 500 included) at every whole minute 1-35 as `gm` (minute: [sum of gold, games];
  `goldTimes` in `src/clear.ts`, `addGold` in `src/stats.ts`; 35 more keys per jungle row). The page takes the average
  once a minute has 20 games, in a straight line between minutes. A fight at minute 30 happens only in games that last
  30 minutes, so those are the right games and no share cut is needed (unlike levels). Until then, and past the last
  measured minute, a fallback from the row's real totals: 500 at 0:00, 551 at 1:30 (passive gold only), `GOLD_AT_10`
  (3,500, the one hand estimate), then a straight line to the jungler's real average gold at its average game length,
  carried on past it (live Master+ 2026-12-04: 11,900-13,800 gold at 26.7-27.9 minutes over 10 popular junglers; the
  line from 10:00 is about 500-600 a minute). The old formula, 500 + (gold per minute - 120) × minute, gave 4,100 at
  10:00 and only about 10,000 at 27:00 (real: 13,000). Less 450 for the pet. Effect on `duel-gaps.mjs 0` (48 pairs):
  RMS gap 12.5 → 12.5 with levels equal, 13.5 → 13.1 time-weighted. Empty until the crawler change is deployed.
- **Shopping (built):** only at recalls, with the gold earned by then (`goldAt`). Recall times (2026-12-04,
  `recallMinutes` in duel.js) are real: the crawler records each jungler's first 10 trips to the shop from timelines'
  `ITEM_PURCHASED` events as `rc` (nth shop: [sum of seconds, games]; `recallTimes` in `src/clear.ts`, 10 more keys per
  jungle row). Purchases before 1:30 are the starting items; purchases less than 45 s apart are one trip; a shop after
  dying counts (the jungler still spends its gold there). A shop is used once it has 20 games. Until then the fallback
  is the estimate `RECALLS` (3:36, 7:30, 11:00, then every 3.5 minutes), moved by as much as the last measured shop
  before it differs from its own guess, and never earlier than the shop before. Empty until the crawler change is
  deployed. Each item in the keystone's most common order is bought through its recipe: the recorded component order for
  the first three items, the game's recipe (`from` in items.json) otherwise, sub-components included; a half-bought item
  leaves its parts in the bag. Before the first recall a jungler has only its pet. Audit of all 46 junglers on live
  Master+ data: Lee Sin at level 6 has Long Sword and Pickaxe, Eclipse by 11; Jarvan IV Tiamat at 6, Profane Hydra by 11.
- **Runes (built):** the most common full page and shards, every rune's rule applied; only Shield Bash has a gap. Stacks
  that grow over a game follow the minute (`stacksAt`): Legend runes one a minute, Dark Harvest a soul every two minutes,
  Conditioning from 12 minutes. Conqueror, Lethal Tempo and item stacks build up during the fight.
- **Items:** the jungle pet first (Scorchclaw, Mosstomper or Gustwalker, as the build has it), then walk the most common
  item order (`path`), with the first two items' component order (`cmp`) and boots
  timing, buying what the gold allows at that minute. Leftover gold buys the next component.
- **Skill points:** the most common skill taken at each level (`lv`); levels not recorded take R at 6/11/16, then the
  most common max order (`mx`).
- **Runes and shards:** the most common page and shards for the role.
- **Stacks:** none at first (Mejai's, Nasus Q, Veigar): a later option by minute.

## How a fight is played

- **One timeline, both sides:** a two-sided `duel()` in `public/engine.js`, reusing each side's parts, items and runes
  from `simulate()`. Each side's actions change the other's state: health, shields, healing, armor and magic resist
  changes, damage reduction, and crowd control that stops the other side from attacking or casting while it lasts.
- **Combos:** each jungler opens with a known combo, then keeps fighting: casts whatever is back, otherwise attacks.
  `public/combos.js` has one combo before level 6 and one from 6 for 43 junglers, picked from Mobalytics' combo pages
  (read 2026-12-03): duel lines only, no Flash, escapes or gank set-ups. Udyr, Taliyah and Zaahen have none published;
  theirs are written from the ability texts (2026-12-04): Udyr E AA AA, Q AA AA, W AA AA (R AA AA after E once R has a point);
  Taliyah E W Q (the stones stun when W knocks the target through them); Zaahen E Q AA W Q AA (+ R AA), with Q's
  recast carrying its second hit and knock-up (`RECASTS`). Udyr's R has 6 ranks like his other stances (`basicR`: an R with more than 4 ranks): builds give it points at any level (rank n from level 2n-1, last in the max order when nothing is recorded), "ultimates down" leaves it, and his combo plays R whenever it has a point. The page's "Ultimates ready" toggle changes nothing for him.
- **Crowd control on monsters only** doesn't count: a sentence that names monsters or minions and not champions or
  enemies (Taliyah's Q boulder stun, Evelynn W's monster charm). Jayce, Nidalee and Elise use R (form swap) from level 1. Sylas's stolen
  ultimate is left out; Kindred and Ekko cast R when low.
- **Best order of the opening (2026-12-04):** `bestOrders()` tries every trade of the opening's abilities (up to 4! = 24:
  the spot of the 1st, 2nd... ability gets each other one; recasts follow their ability, attacks keep their places) and
  keeps, per side, the one that leaves it most ahead (its share of health left minus the other's) against the other's
  written order from an even start; a tie keeps the written order. The chosen order is used for every head start of
  that level. Form swappers (Jayce, Nidalee, Elise) keep theirs. The page marks a reordered combo with ↻ (the usual
  one on hover). Cost: about 15 ms a level on a desktop, 150 ms a pair. Seen: Lee Sin vs Xin Zhao at 6 plays
  "Q R E Q AA W AA" (kick before E), at 2 "Q AA AA E AA E AA W W"; in three test pairs 23-60 of 68 side-states reorder.
  Not tried: orders chosen per head start, or each side answering the other's best.
- **Assumed:** every ability hits, both start in range (no kiting or walking), no camps, minions or summoners at first.
  Then Smite (both have it: champion damage on the upgraded Smite) and the pet's effect (Scorchclaw burn, Mosstomper
  shield, Gustwalker speed), then Flash and Ignite.
- **Time limit:** 30 seconds; whoever has more health then is ahead, shown as not finished.

## What the engine needs first

- The target's own abilities: shields, damage reduction (Garen W), resist and stat buffs, healing (in TODO as "Enemies'
  defensive abilities").
- Crowd control durations from the ability texts (`<status>` tags: stun, root, silence, knock-up, charm, fear, taunt,
  suppression), and what each stops: roots stop movement and dashes, not attacks.
- Self-healing and life steal applied during the fight, not summed at the end.
- Untargetable and invulnerable windows (Fizz E, Kayle R, Zhonya's), as pauses in the other side's damage.

## Checking it

- Headless tests with answers worked out by hand: two champions with only attacks, then one shield, one stun, one heal.
- Against real results (built 2026-12-04): the crawler records lane-opponent win rates, jungle included (`vs` in the
  jungle row). The page shows "Fights won" (A's share of the 70 cells in the table for the chosen ultimate setting, a
  draw counting half) next to "Real games won" (A's row against B, else B's row turned around), marked "too few to tell"
  under 30 games. A button checks A against its usual jungle opponents (listed junglers with at least 5 games or 1% of
  A's games, most games first, up to 8), computed in the browser one pair after another only when asked, sorted by the
  gap between the two shares. The two aren't the same quantity (a duel isn't a game), so the gap is a pointer to look
  at, not an error size: a pair where the model gives one side most fights while real games lean the other way is where
  to look for what the model is missing.
- **Biggest gaps, live Master+ data, 2026-12-04** (`node scripts/duel-gaps.mjs`, both ultimates up; fights won vs games
  won). Lee Sin vs Nidalee 100% vs 46%, Lee vs Qiyana 100/51, Viego vs Qiyana 97/53, Hecarim vs Lee 10/53, Jarvan IV vs
  Qiyana 96/53, Hecarim vs Viego 14/56, Kha'Zix vs Lee 13/50, Kha'Zix vs Jarvan 16/53, Lee vs Vi 19/50, Lee vs Jayce
  81/52. Lee vs Jarvan, Viego and Graves, and Graves vs Jarvan and Viego, are within 6 points. The pattern: Qiyana,
  Nidalee, Hecarim, Kha'Zix and Jayce lose almost every cell, Vi wins every cell. What the engine does with them (level 6,
  even start, read from the fight log and parsed parts):
  - Vi E has 2 charges with a 14/12.5/11/9.5/8 s refresh; the data has no refresh time (`@AmmoRechargeTime@`) and a 1 s
    cooldown, so she casts it four times in 5 s. Fixed 2026-12-04: `CHARGES` in labels.js gives the count and refresh;
    a fight spends a charge per cast and refreshes one at a time (haste applies). Lee Sin vs Vi went from 19% fights won
    to 36% (real 50%). Zyra W (0 s cooldown) is left: her seeds do nothing in a duel.
  - Kha'Zix Q always dealt its plain damage; the isolated version (x2.1) is parsed as an off alternative. Fixed
    2026-12-04: `ISOLATED` in labels.js turns it on in duels only (the calculator keeps the plain damage). Not modeled:
    evolved Q's 45% cooldown refund and evolved W's stronger slow on isolated targets (the evolution choice isn't known).
  - Hecarim W parsed as damage only, and Q's stacks were missing. Fixed 2026-12-04 (duels only): `GUARDS` in labels.js
    gives W's bonus armor and magic resist for 4 s from the cast (the other side's hits landing then are rescaled with
    its penetration and reductions) and heals 25% of all his damage meanwhile (Ignite cuts it); `RAMPS` gives Q a stack
    per hit (0.75 s off its cooldown, +3% +3% per 100 bonus AD damage, up to 3, 8 s). W's 12.5% from allies doesn't
    apply. E's opening charge: see distance damage below. Not re-measured on live data yet.
  - Qiyana: W refreshes Q's cooldown (her combo's second Q never came), W's on-hit magic damage and her passive's
    bonus damage were missing. Fixed 2026-12-04 (duels only): `RESETS` in labels.js makes Q ready when W is cast
    (engine `resets`); `SET_UP` (merged like `ISOLATED`) has her fight enchanted, so W's on-hit counts on every attack,
    and her passive lands with her first attack or ability (engine part `on: "first"`) and again after each W, taken as
    a new terrain. Assumed: she is enchanted before the fight and every W picks a different terrain. Not modeled:
    R's terrain stun length.
    Q's terrain (2026-12-04, duels only): her Q is Rock's. The tremor (0.6 x the slash) is added when the target is
    below half health as the cast starts (`low` on a part, `SET_UP` in labels.js). Ice's half-second root and Wild's
    stealth change nothing when both stand in range, so Rock is the best pick in this model. The health checked is the
    one in her own simulated fight (her damage only), so the tremor comes late when the other side's damage isn't
    counted. Live Master+ data after the change (`duel-gaps.mjs 0 Qiyana`): fights won vs games won Lee 23/50, Hecarim
    23/48, Viego 26/48, Jarvan 26/47, Sylas 33/54, Talon 34/47, Graves 36/48, Jayce 49/54; Lee went 77% to 77%, so the
    tremor isn't what she is missing.
    W's attack speed (2026-12-04): `BUFFS` in labels.js had it as an effect of casting W, and casts don't give attack
    speed in duels, so she fought at her bare attack speed. It is W's passive while enchanted (15/20/25/30/35%), now
    marked passive (`pas`); the calculator shows it on by default too. Level 6, no items: 0.74 to 0.83 attacks a second.
    Live Master+ data after (`duel-gaps.mjs 0 Qiyana`), fights won vs games won: Lee 33/50 (was 23), Hecarim 33/48 (23),
    Viego 34/48 (26), Jarvan 39/47 (26), Graves 41/48 (36), Sylas 51/54 (33), Talon 47/47 (34), Jayce 59/54 (49).
  - Nidalee (and the other form swappers): the combo's Q, W and E after R were the human abilities again, so she
    never fought as a cougar, and R spun every 3 s doing nothing. Fixed 2026-12-04: in the opening each R swaps form
    and Q/W/E become the other form's ("Q2") where it has one; the fight then stays in the form the combo ends in
    (casts marked `combo` only play in the opening). A form swap's R starts with a rank at level 1 plus points spent
    (was the larger of 1 and the points), and Nidalee's cougar abilities take R's rank (`RANKED_BY_R`). Hunted (`MARKS`,
    engine `mark`): javelin or trap marks the target for 4 s; Takedown deals 30% more and Pounce is back after its
    3/2.5/2/1.5 s instead of 6. Assumed: the javelin lands at once (no flight time).
    Lee Sin vs Nidalee at level 6, no items: Lee won with 372 health left before, 86 after. Not re-measured on live data.
  - Form swaps mid-fight (2026-12-04): after the combo, R swaps form whenever the current form has nothing ready and the
    other form has something ready (engine casts with `form` 0/1 and one `swap`; every fight starts in form 0). Q, W, E
    are the first form's, Q2, W2, E2 the other's; a slot with no second version has nothing to cast in the other form
    (Jayce's cannon E, Elise's spider W and E). Each form's cooldowns run on their own. Lee Sin (Q3 W1 E1 R1) vs Nidalee
    (same points), level 6, no items: Nidalee now swaps back for Bushwhack and Primal Surge about 4 s in and wins at
    head starts -3, 0 and +3 (152 health left at 0). Not modeled: Jayce's free swap bonuses beyond R's own parts,
    Elise's spider passive healing; whether swapping as soon as possible is the best play.
  - Distance damage (2026-12-04, duels only): `DISTANCE` in labels.js gives the opening cast's share of the way from
    minimum to maximum damage, dealt once with the side's first damage (`withDistance`, an `on: "first"` part of max
    minus min); later casts are up close at the minimum. Chosen: halfway for Nidalee's javelin (minimum within 525
    units, maximum 3.25x at 1,300, so about 900 units) and Hecarim's E. Level 6, no items, Lee Sin vs Nidalee at an even
    start: Nidalee wins with 493 health left (152 at the minimum). Hecarim vs Lee unchanged (rank 1 E adds 15 damage).
  - Lee Sin beat 6 of his 8 usual opponents at every level. Checked 2026-12-04: the cause was his opponents (the Vi,
    Kha'Zix, Hecarim, Qiyana and Nidalee fixes above), not Lee. Re-measured (`duel-gaps.mjs 0 LeeSin`): model 77% vs real
    50% against Qiyana, Jayce 70/52, Naafiri 63/49, Nidalee 53/46, Graves 57/52, Viego and Jarvan 53/50-51, Vi 36/50.
    Energy ruled out: replaying his casts in 60 fights (Jarvan, Vi, Qiyana, Graves, Viego; levels 3, 6, 11, 18; head
    starts -5, 0, 5; no items) with 200 energy, 10 a second, 50 a cast, recasts charged 30 and Flurry's refunds, his
    lowest energy is 5 (level 6) and over 60 from level 11, so costs would delay at most one late cast. Lee's own model
    is short, not long: Flurry's 40% attack speed for two attacks after each cast is off (`BUFFS` has it as a hand-set
    buff), and Q2 always deals its minimum (it grows to double with the target's missing health). Both are queued.
- **Buffs on a timer (2026-12-04).** Every `BUFFS` entry that isn't permanent (`pas`) was dropped in duels: only
  `cast` entries that shred the target started when cast, and they were Garen's alone. Now `cast` also works for attack
  speed on the champion (`give: { as }`), `by` names the abilities whose casts start it (the slot itself otherwise) and
  `hits` ends it after that many attacks; the attack after each buffed one comes at the faster speed. Lee Sin's Flurry
  is the first: 40% for two attacks within 3 s after any cast. The calculator shows it as "when P is cast". Live
  Master+ data after (`duel-gaps.mjs 0 LeeSin Qiyana`), fights won vs games won: Lee vs Jayce 79/52 (was 70), Naafiri
  73/49 (63), Qiyana 73/50, Graves 63/52 (57), Viego 60/50 (53), Nidalee 59/46 (53), Jarvan 57/51 (53), Vi 43/50 (36).
  Lee was short a real mechanic, so the bigger gaps point at his opponents. Still dropped in duels, not timed yet: Viego
  E, Wukong E and Q's shred, Rek'Sai Q, Kindred Q, Nidalee E, Vi W, Sylas P, Rengar Q and R's shred, Udyr Q, Master Yi R,
  Briar W, Skarner Q, Bel'Veth P, Ambessa P, Diana's empowered attacks, Jarvan IV Q's shred and E's aura, Evelynn W,
  Karthus W, Sion E, Sejuani P, Aatrox R.
- **Qiyana still trailing (2026-12-04).** After the W attack speed fix: Lee 27% of fights vs 50% of games, Hecarim
  33/48, Viego 34/47. Found and fixed: the shop stopped at the first recipe part it couldn't afford, so a jungler whose
  recorded order starts with a dear part walked in with gold unspent (Qiyana at level 6: 600 of 1,430 spent, Lee 1,225
  of 1,250). It now skips that part for the cheaper ones after it (Qiyana 950 at level 6; the next finished item still
  waits). Live Master+ data after (`duel-gaps.mjs 0 Qiyana`): Lee 27/50 (same), Hecarim 36/48 (33), Viego 34/47, Jarvan
  40/47 (39), Graves 41/48, Sylas 50/54, Talon 47/47, Jayce 61/54. Not gold: with no items and no runes Lee still wins
  the even start at levels 3, 6, 9 and 13 (level 3: 155 health left of 834). At level 3 their attacks and spells come
  to about the same (799 vs 803 damage); Lee's two W shields (60 each, 8 s apart) decide it. What the model leaves out
  of Qiyana's side: every fight starts in range, so Wild Q's stealth, Ice Q's root (no kiting) and walking out of Lee's
  reach between cooldowns count for nothing, and R's terrain stun is a flat 1 s. Her one cooldown for Q, W and R (7, 7,
  120 s) is right: the game files give the same at every rank (see the cooldown check below).
- **Cooldowns checked against the game files (2026-12-04).** Every listed jungler's Q, W, E and R cooldowns compared
  with CommunityDragon's 16.23 files (`Cooldown` per rank, `mMaxAmmo`, `mAmmoRechargeTime`). Our data (Data Dragon)
  matches the files' `Cooldown` everywhere; the older `cooldownTime` differs for Zaahen Q and W, Lee Sin W, Nocturne R
  and Zac E and is stale. One value at every rank is real for Udyr, Taliyah E, Lee Sin W and E, Jarvan IV W, Hecarim Q
  and W, Viego W, Qiyana Q, W and R, Kha'Zix Q and W, Nidalee Q and E, Kindred Q, Lillia E, Shaco W and E, Cho'Gath Q,
  Master Yi E and R, Elise Q and W, Xin Zhao E, Zyra E, Nocturne Q, Evelynn Q and E, Rek'Sai W and E, Zac W, Briar E,
  Nunu W, Karthus W and Zed Q. Lost: abilities with charges, whose real wait is the recharge (the data's cooldown is
  the 0-1 s between casts, and the duel drops casts under 1 s). Fixed in `CHARGES`: Rengar Q, W, E (one charge each:
  6/5.5/5/4.5/4, 16/14.5/13/11.5/10, 10 s; he fought with R and attacks only) and Karthus Q (two charges, 1 s; he
  never cast it). Vi E's refresh is the files' 12/11/10/9/8 s, not the wiki's 14/12.5/11/9.5/8. Jayce W and Master
  Yi W have no cooldown in the files (Data Dragon's 10 s is used). Left as is: Zyra W and Ivern W (nothing in a duel),
  Talon E and Vi W (0 s, no damage cast). Bel'Veth R (1 s, needs Void Coral) and Sejuani E (1.5 s, needs
  four frost stacks) were cast nearly every second: fixed 2026-12-04 in `NEEDS` (below). Karthus E (0.5 s toggle aura) and Shyvana R (fury,
  0 s) are dropped. Live Master+ data after (`duel-gaps.mjs 0 Rengar Karthus Vi`), fights won: Karthus 0% everywhere
  to 14-31% (93% vs Taliyah), real 43-60%; Rengar vs Lee 6 to 16, Hecarim 10 to 21, Jarvan 13 to 23, Wukong 13 to 26,
  Graves 27 to 31 (real 45-55%); Vi unchanged within a point. Rengar's passive (bush leap, Ferocity's empowered casts)
  is still missing.
- **Abilities that wait for what they need (2026-12-04, `NEEDS` in labels.js, engine `needs`).** Bel'Veth R's active
  eats Void Coral, which only a champion or epic monster takedown leaves, so in a 1v1 it is never cast (opening and
  fight); its passive true damage on attacks still counts. Lavender stacks: see below. Sejuani E needs four frost stacks: one an attack, two from W (both swings apply them, per its
  text); her combo Q AA W AA E reaches four, and an opening skips an E cast early. Level 9, no items, ranks Q5 W1 E2
  R1 (Sejuani Q1 W5 E3): Sejuani's E went from 18 casts in 30 s to 9; Bel'Veth vs Graves from a win with 326 left to
  a loss (Graves 732 left), vs Lee Sin from 601 left to a loss (559); Sejuani still beats Lee (743 to 376 left) and
  Graves (485 to 245). Not compared with real win rates yet.
- **Toggled auras (2026-12-04, `TOGGLES` in labels.js, duel `aura` events).** Karthus E (Defile, 0.5 s toggle) was
  dropped as a cast under 1 s, and in his level 1-5 combo dealt one second of damage once. Now a toggle is never cast:
  it switches on when the side can first act (after a head start or crowd control) and deals its per-second damage then
  and every second after, through stuns and silences, worked out at the side's stats against the target's resists
  (Karthus W's shred, runes' damage increases and mana drain not counted). Live Master+ data after
  (`duel-gaps.mjs 0 Karthus`), fights won vs games won: Lee Sin 39/50 (was 14-31% everywhere), Kha'Zix 50/60,
  Jarvan 53/60, Graves 50/43, Hecarim 49/56, Qiyana 54/51, Talon 46/47, Taliyah 100/59 (queued).
  Not modeled: Karthus's passive (casting for 7 s after death).
- **Shyvana's dragon form (2026-12-04, `DRAGON` in labels.js, engine `dragon`).** R turns on Dragon Form, which lasts
  while her Dragon Fury holds. From the game files (shyvana.bin): a bar of 10 segments of 10 (100), FuryDrainPerSecond
  6.67 (15 s from full with no strikes), Fury_Generation 1.25 per strike (an attack, or a cast that deals damage),
  FuryDragonFormMult 3 in the form (the tooltip's +200%). The engine starts the bar full at R's cast, drains it by the
  second, fills it per strike and ends the form when it runs dry. While it lasts: R's bonus health (150/250/350, current
  and maximum; the cap goes back at the end, health above it is lost), Q's bite (1.5x Q's damage as true damage), E's
  pulse (1.25x E + 6.25% max health) and 2 s of its trail, and W's heal (60-100 by level + 4-8% of her own missing
  health, worked out in the duel where her health is known; engine heals carry `missing`). Assumed: with R up she starts
  the fight with a full bar (her clear fills it; fury from the clear isn't modeled), and the target stays in E's trail.
  The other side's damage that scales with her maximum health uses her human health.
  Level 6, even start vs Lee Sin: before, Lee won with 347 left; after, Shyvana wins with 484 of 1,150 left (Q 138 to
  454 with the bites, E 74 to 187); the form never ran dry in 30 s. Live Master+ data (`duel-gaps.mjs 0 Shyvana`),
  fights won before/after vs games won: Lee 13/56 (46), Viego 17/54 (50), Jarvan 21/61 (52), Wukong 14/63 (45),
  Talon 36/69 (53), Hecarim 33/77 (48), Graves 34/73 (42), Sylas 43/79 (40). From too few to too many: she now wins
  every even start from level 6. Queued.
- **Rengar's Ferocity (2026-12-04, `EMPOWER` in labels.js, engine `empower`).** Each Q, W or E gives 1 Ferocity
  (R doesn't); at 4 (the passive's MaxFerocity) the next Q, W or E is empowered: it deals the text's Max Ferocity
  damage instead (the second part each ability's reader finds) and spends all four without gaining one. He starts a
  duel at 1, from the bush leap that opens it. His post-6 combo R Q AA E W Q ... empowers the second Q. Not counted:
  empowered Q's attack speed, W's cleanse and heal (W's heal of damage taken isn't read at all), E's root (roots don't
  stop a fight here), the move speed, Bonetooth Necklace's AD from takedowns, R's leap damage on top of the cast, and
  Ferocity running out between fights. Live Master+ data (`duel-gaps.mjs 0 Rengar`), fights won before/after vs games
  won: Talon 23/26 (55), Kha'Zix 27/33 (55), Qiyana 26/29 (53), Jarvan 23/26 (48); Lee Sin 16, Viego 20, Hecarim 21,
  Graves 31 unchanged (55, 54, 45, 51). Still 20-39 points under; queued.
- **Buffs timed from the cast (2026-12-04, `cast` in `BUFFS`).** These were dropped in duels (neither always on nor
  timed) and now start when cast, for the text's seconds: Kindred Q (35%, 4 s), Wukong Q's armor shred (3 s) and E
  (5 s), Rek'Sai Q (next 3 attacks within 3 s), Viego E (whole Mist, 8 s: he's taken to fight inside it), Briar W
  (Blood Frenzy, 5 s), Jarvan IV Q's shred (3 s) and E's standard (8 s), Karthus W's shred (5 s), Master Yi R (7 s),
  Nidalee E (7 s), Rengar Q (next 2 attacks within 5 s) and R's flat shred (4 s), Sion E (4 s), Udyr Q (4 s). Still
  not timed: Vi W, Sylas P, Ambessa P, Diana's and Skarner Q's empowered attacks (set off by attacks, or
  no seconds in the text), Evelynn W (shred only with the charm), Sejuani P, Aatrox R (AD on a timer isn't supported).
  Live Master+ data, fights won before/after vs games won: closer for Rengar (Lee 16/24 of 55, Qiyana 29/40 of 53),
  Udyr (Lee 7/14 of 60, Hecarim 14/27 of 49), Rek'Sai (Lee 11/23 of 48, Kha'Zix 34/49 of 44), Kindred (Graves 14/23
  of 52); now too high: Wukong (Lee 27/56 of 51, Rengar 73/89 of 50, Hecarim 50/70 of 54), Briar (Qiyana 34/79 of 57,
  Graves 39/67 of 49), Jarvan IV (Jayce 70/80 of 52, Hecarim 56/69 of 52), Viego (Talon 59/69 of 45). Queued.
- **Lee Sin vs Jayce (2026-12-04).** Lee won 79% of fights vs 52% of games. Read from the level 6 fight (no items, both
  Q3 W1 E1 R1, even start; Lee won with 382 health left), four things on Jayce's side were wrong or missing:
  - Swapping back to the hammer is the data's second R (R2, Mercury Hammer: the next attack deals 25 magic damage, +35 at
    6, 11 and 16, plus 30% bonus AD), but every swap cast R, which deals nothing. A swap's cast now has `back: "R2"`
    when the champion has one; swapping back to form 0 casts it (engine `back`). Dealt at the swap, not on the next attack.
  - The swap to the cannon shreds 20% armor and magic resist (+5% at 6, 11 and 16) for 5 s on the next attack: now a
    `cast` shred on R in `BUFFS`, from the swap.
  - Hyper Charge (W2) dealt its 70-110% AD once, as a cast. It is three attacks at the most attack speed that deal that
    instead: `LABELS` makes it `instead` for the 3 attacks `after` it, and `BUFFS` gives W2 attack speed to the cap for
    3 hits (5 s; a number set by hand, shown as "the most attack speed" in the calculator). `BUFFS` now finds an
    ability by key first, so a second form's ability (`W2`) can carry a buff.
  - The combo's E after the swap to the cannon cast the hammer's Thundering Blow (knock back and 8% max health). The
    data has no cannon E (Acceleration Gate deals nothing itself), so in the other form a slot with no second version
    is now dropped from the opening, as it already was mid-fight (Elise's spider W and E too).
  Same fight after: Lee wins with 285 left. Live Master+ data (`duel-gaps.mjs 0 LeeSin Jayce`), fights won vs games
  won: Lee vs Jayce 66/52 (was 79), Jayce vs Jarvan 29/48, Viego 30/46, Graves 41/47, Hecarim 44/46, Kha'Zix 41/43,
  Talon 46/44, Qiyana 46/47. Lee vs Jarvan 43/50 and Viego 46/50 (were 57 and 60, from the timed Jarvan IV and Viego
  buffs before this), Naafiri 73/49, Qiyana 73/51. What is left for Jayce: his 500-unit cannon range (every fight
  starts and stays in range, so poke and kiting count for nothing), the hammer stance's armor and magic resist (queued),
  hammer W's mana, the gated Shock Blast (1.4x; his combo casts the gate after the blast), and the swap's move speed.
- **Lee Sin vs Naafiri (2026-12-04).** Lee won 73% of fights vs 49% of games. Naafiri's Packmates dealt nothing, R's
  shield (only on the recast after a takedown) came with every cast, and Q's recast dealt both its minimum and maximum.
  Now (labels `count` and `grow`, engine `partsOf`): each of her attacks adds one Packmate hit per Packmate (the files'
  10-20 +4% bonus AD; 2 Packmates, 3 at 9, 4 at 12, 5 at 15, the passive's cap; the wiki gives them her attack speed),
  the shield is off, and Q's recast grows from its minimum to double with the target's missing health (exact with no
  bonus AD; the files' maximum has 0.7 bonus AD instead of 0.8). Level 6, no items, both Q3 W1 E1 R1, even start: Lee
  wins with 166 left (179 before). Live Master+ data (`duel-gaps.mjs 0 Naafiri`), Naafiri's fights won before/after vs
  games won: Lee 27/31 (51), Jarvan 31/30 (53), Viego 36/30 (49), Kha'Zix 44/39 (54), Nidalee 40/36 (47), Graves 43/44
  (49), Talon 57/47 (45), Qiyana 54/49 (50); mean gap 12.3 to 11.9 points. Still missing, all on her side: W (22% AD and
  move speed for 5 s, 1 s untargetable, 2 more Packmates for the last 3.75 s; AD on a timer isn't supported), Prey Drive
  (Packmates' next attack after an ability +30%, up to 3 stored), Packmates attacking while she casts, R's Packmate
  dash damage (10% of R's each), and Packmates' own health (Lee's E and R can kill them).
- **Jayce's hammer stance (2026-12-04, `stance` in `GUARDS`, duel `unguard` events).** Mercury Cannon's text (R2 in
  the data) gives the hammer 5 armor and magic resist (+7 at 6, 11 and 16, +7.5% bonus AD). A `stance` guard is up
  before the fight (every fight starts in form 0, the hammer), ends at each swap to the cannon (an R cast) and comes
  back at each swap to the hammer (R2), on Jayce's own clock, so crowd control on him delays the swap and the change
  with it. Level 6, no items, both Q3 W1 E1 R1, even start: Lee still wins with 285 left, the fight 1.2 s longer.
  Live Master+ data (`duel-gaps.mjs 0 Jayce`), Jayce's fights won before/after vs games won: Lee 34/36 (48), Jarvan
  29/30 (48), Viego 30/30 (46), Graves 41/43 (46), Kha'Zix 41/46 (43), Talon 46/47 (45), Qiyana 46/56 (48), Nidalee
  41 (43). His range (cannon poke and kiting) is still the biggest thing left out.
- **Naafiri's W and Prey Drive (2026-12-04, `BUFFS` Naafiri, `HIDES` in labels.js, duel `hide` events).** Timed
  buffs could only give attack speed; a timed `give` now adds any stat for its seconds (the sim recomputes stats when it
  starts and before the first attack or cast after it ends), and two new timed fields boost one part: `more` (a share
  more) and `pack` (that many more of a part counted by `count`, so 2 Packmates on a cap of 2 double them). W gives 22%
  of total AD (worked out at the side's stats before buffs) and 2 Packmates for its 5 s. Prey Drive makes Packmates hit
  30% harder (x1.3 in the text) after any Q, W, E or R; how long isn't in the game files, so 3 s is assumed and the
  side card says so. W's 1 s untargetable holds the other side's attacks and casts until it ends (like a stop on them,
  tenacity can't shorten it); damage over time already on her keeps ticking, and the other side's own heals and
  shields wait too (simplification). Level 6, no items, Q3 W1 E1 R1, Naafiri vs Lee/Jarvan/Graves/Hecarim/Viego/
  Kha'Zix/Talon/Qiyana at head starts -3/0/+3: she wins 0/3/7 of 8 (Hecarim beats her at all three). Not compared with
  live win rates this run.
- **Rengar's W heal (2026-12-04, `RECOVERS` in labels.js, duel `recover` events).** Battle Roar heals 50% of the damage
  taken in the last 1.5 s (empowered or not); it wasn't read at all. Each W cast now heals that share of what landed on
  him in the window, the cast's moment included, shields' share counted, healing changes and Ignite applied. Kha'Zix vs
  Rengar at level 6 (live builds, both Q3 W1 E1 R1, even start): Kha'Zix won with both at 0; now Rengar wins with 202
  left (his W at 0.9 s heals about 200 of Kha'Zix's opening). Live Master+ data (`duel-gaps.mjs 0 Rengar`), Rengar's
  fights won before/after vs games won: Kha'Zix 44/53 (55), Lee Sin 24/27 (54), Viego 29/30 (54), Jarvan 26/30 (48),
  Talon 37/47 (55), Hecarim 30/31 (44), Qiyana 40/60 (53), Graves 41/47 (51); mean gap 18.0 to 12.9 points. Still out:
  empowered Q's attack speed, W's cleanse, Bonetooth. His Q's text damage includes the attack it empowers, and the
  combo's attack after it is counted too (about one attack too many per Q); queued.
- **Rengar's Q is his next attack (2026-12-04, `LABELS` Rengar Q `instead`, engine `charge`).** Savagery's text
  damage (rank + 105% AD; empowered: level + 120% AD) is the empowered attack itself, but it was dealt at the cast and the
  combo's attack after it dealt AD again: about one attack too many per Q. Both parts now replace the next attack
  (`on: "instead", after: 1`), and an empowered cast charges only its empowered part (`empower.parts`), counted once
  even though its default count is 0 (the engine's `boosted` keys). Known answers: made-up Q 100/300 instead of the next
  attack, Ferocity from 1: hits 100, 50, 20, 300, 60; Rengar level 9 (Q5): the attack after each Q is that Q's part,
  every other attack his AD. Rengar without items, even start, vs Lee Sin, Jarvan IV, Graves, Hecarim, Viego, Kha'Zix:
  level 3 left 2 wins of 6 to 1 (e.g. Lee -170 to -272), level 6 3 wins to 0 (Lee -11 to -172, Viego +105 to -83).
  So he now loses even more often than before against real 45-55% of games; still out: empowered Q's attack speed
  (+50-101% for 5 s), Q resetting the attack timer, Bonetooth AD, W's cleanse, the bush leap. Not re-measured on live
  data (no live run here).
- **Rengar's Q attack reset and empowered attack speed (2026-12-04, SWINGS in labels.js, engine swings; BUFFS
  strong/weak).** Savagery resets the attack timer: an attack can come right after the Q's 0.25 s cast instead of
  waiting out the swing it interrupted (any slot listed in SWINGS, in the opening and the fight). Empowered Q gives
  its own attack speed (EmpoweredQAS: 50% + 3% a level after 1, 65% at 6, 74% at 9) for 5 s, on every attack; the plain
  Q's 40% for 2 attacks is then not given too (taken as replaced, not stacked: unconfirmed in game). Timed buffs marked
  strong start only on an empowered cast, weak only on a plain one. Known answers: toy side at 0.6 attacks a second,
  A then Q: second attack at 0.5833 s with the reset, 1.6667 s without; weak 40%/2 hits and strong 100%/5 s: attacks at
  0.25, 1.4405, 2.6310, 4.5476, 5.3810. Live Master+ data (duel-gaps.mjs 0 Rengar), fights won before/after vs games
  won: Lee Sin 11/23 (54), Viego 16/24 (54), Jarvan 14/23 (48), Talon 24/39 (55), Hecarim 16/30 (44), Qiyana 26/39
  (53), Graves 27/39 (51), Kha'Zix 33/46 (54); RMS gap 31.5 to 20.6 points. Still out: Bonetooth AD, W's cleanse,
  R's leap and the bush leap's first-hit crit.
- **Sudden Impact on Rengar's opening leap (2026-12-04, `DASHES` in labels.js; rune 8143 in effects.js).** Rengar
  runs Sudden Impact (20-80 true damage by level on the first damaging hit within 4 s of a dash, leap or stealth exit,
  10 s cooldown), but its toggle was off in duels, so it never fired, though every one of his fights opens with the
  bush or R leap. `DASHES` `start` now starts his fights with it armed. The rule also fired every 10 s for as long as the toggle
  was on (calculator and duels); it now fires only within its 4 s from the start, so once. Known answer: a level 9
  side, attacks for 30 s: one proc of 48.24 at 0 s, none after. Live Master+ data (`duel-gaps.mjs 0 Rengar`), fights
  won before/after vs games won: Lee Sin 23/23 (54), Viego 24/26 (54), Jarvan 23/29 (48), Talon 39/41 (55), Qiyana
  39/40 (53), Hecarim 30/33 (44), Graves 39/41 (51), Kha'Zix 46/51 (54); RMS gap 20.6 to 18.5 points.
  Still behind against Lee and Viego at every level. Level 9, even start, vs Lee (live builds: Rengar Serrated Dirk and
  Caulfield's, Lee Pickaxe, Caulfield's and a Long Sword): Lee wins with 450 of 1,463 left in 6 s; Lee's Q deals 818
  (both Q1 and Q2 twice), his attacks 644; Rengar's attacks (with his Q) 919, W heals 240. Left out on Rengar's side:
  Bonetooth's AD (not in the files), arriving with more than 1 Ferocity (an empowered first cast), W's cleanse; other
  leapers: next entry.
- **Sudden Impact from dash casts (2026-12-04, `DASHES` `by`, engine `dashes`).** Of the listed junglers, 12 run Sudden
  Impact in their live build (Graves, Qiyana, Kha'Zix, Rengar, Nidalee, Ekko, Kindred, Kayn, Master Yi, Evelynn, Briar,
  Zed). A cast in `by` (not a recast) arms it for 4 s from the cast: Graves E, Qiyana W and E, Kha'Zix E, Nidalee's
  Pounce (W2), Ekko E, Kindred Q, Kayn Q, Master Yi Q, Briar Q and W, Zed R, by the texts' "dashes", "leaps", "vaults",
  "teleports", "pounces". Left out: Zed's W swap (a recast; the W cast's shadow dashes, not Zed), Evelynn (E dashes only
  when empowered by camouflage, from 6; her camouflage isn't modeled). Kha'Zix R (added 2026-12-05): leaving its 1.25 s
  invisibility arms the rune; counted from the cast, since his next strike ends it, and recasts (evolved R) don't count.
  Known answer: level 9, R then attacks: one proc (48.24 true before resists) on the first attack; attacks alone none.
  Live Master+ (`duel-gaps.mjs 0 Khazix`): unchanged, RMS 9.4 equal levels, 14.3 time-weighted, since his combo's E leap
  right after R already arms it and the rune's 10 s cooldown blocks a second proc. Known answer: a level 9
  side, A A Q A with Q a dash: one proc, on the attack after Q. Live Master+ data (`duel-gaps.mjs 0` with the ten
  dashers), 80 pairs, RMS gap 21.2 to 20.3 points; per champion (RMS before/after): Kha'Zix 14.2/11.6, Graves 8.4/7.1,
  Qiyana 11.7/10.8, Kindred 36.6/32.6, Zed 33.1/32.2, Nidalee 13.8/13.7; slightly worse where already too high: Kayn
  17.7/18.7 (Hecarim 60 to 73 vs 45), Briar 19.5/20.1, Ekko 14.8/15.0, Master Yi 24.2/24.5.
- **Rengar vs Lee Sin and Viego: R stays first, and the Ferocity he arrives with (2026-12-04, `orders` in duel.js).**
  The best-order search traded R with Q, E and W like any ability, so from level 9 Rengar played "Q R A E W R A A A":
  a Q before the leap that R is, and his second Q (the empowered one) turned into an R on its 100 s cooldown. With
  `DASHES` `start` and R first in the opening, R now keeps its place and only Q, E and W trade (6 orders, was 24).
  Known answer: Rengar level 9 (Q5 W1 E2 R1) has 6 orders, all starting with R, among them "R E A W Q E A A A". The
  impossible order had scored better, so the gaps widen a little: live Master+ (`duel-gaps.mjs 0 Rengar`) RMS 20.3 to
  21.3 points; Lee 23% (real 54), Viego 26% (54), Qiyana 31 to 29% (53), Jarvan 29 to 27% (48).
  What the empowered cast is worth: at level 9 the empowered Q (35 + 15 a level + 120% AD) is about the plain rank 5
  Q (160 + 105% AD); its value is the attack speed, W's bigger heal and E's root. The next cause found is the
  Ferocity he arrives with: the duel starts him at 1 (the leap's). Trying 4 (an empowered first cast, as when stacked
  in the bush or during R's camouflage) at every level, RMS 21.3 to 13.7: Lee 23 to 29%, Viego 26 to 31%, Jarvan 27
  to 31%, Hecarim 30 to 39% (44), Qiyana 29 to 50%, Graves 36 to 49% (51), Kha'Zix 43 to 56% (54), Talon 39 to 56%
  (55). Not adopted: in game the casts that stack it put Q, W and E on cooldown (not modeled), and whether Ferocity
  holds out of combat long enough is unconfirmed. Decided (2026-12-04): a toggle on the page, off by default; see "Conditions a
  jungler arrives with". Lee and Viego stay 20+ points under even then; left after: W's cleanse (Lee's Q twice in 6 s is right, see
  "Lee Sin's Q cooldown starts on Q1").
- **Viego's Q second hit (2026-12-04, `LABELS` Viego Q `by`, `drain`; engine `charge`, `onHits`).** Blade of the Ruined
  King's passive: his first attack after a damaging ability hits again for 20% AD + 15% AP and heals 150% of what it
  dealt (HealModVsChamps; against champions only). Part 1 of Q, read as a cast part and switched off, is now an on-attack
  part charged once (`after: 1, max: 1`) by any Q, W or R cast (`by`; E deals no damage), healing `drain` x what it
  dealt. "Recently damaged" has no window in the text, so any earlier cast counts. Known answers: made-up Q/W with a 30
  true second hit: Q A A W A E A gives 100, 60, 30, 60, 50, 60, 30, 60 and heals 45, 45; two casts before an attack
  give one second hit; no heal against a monster. Viego without items, even start, vs Lee Sin, Jarvan IV, Graves,
  Hecarim, Rengar, Kha'Zix (Rengar's Q fix also in): level 3 wins 1 of 6 to 3 (Lee -165 to -80), level 6 0 to 3 (Lee
  -126 to +20, Hecarim -172 to -122). Not re-measured on live data.
- **Viego vs Hecarim (2026-12-04).** Viego won 76% of fights vs 44% of games; at level 6 (live builds, both Q3 W1 E1
  R1, even start) he won with 93 left. Two crowd-control readings were wrong (`ccOf`, every champion): a length given as
  a range ("for @StunDuration@ to @MaxStunTT@ seconds", by charge or distance) wasn't read and fell back to 1 s, and
  "Other nearby enemies are Knocked Back" (Viego R, Camille R) was put on the target. A range now gives its low end
  (casts aren't charged and land up close): Viego W 0.25 s (was 1), Hecarim R 0.75 (1), Galio W 0.5 (1), Sion Q 1.25
  and R 0.75 (1), Qiyana R unchanged (its later "Stun" still defaults to 1 s); a sentence starting "Other" is skipped.
  Live Master+ data (`duel-gaps.mjs 0 Hecarim Viego`), fights won before/after vs games won: Viego vs Hecarim 76/63
  (44), Talon 69/59 (45), Kha'Zix 67/59 (47), Qiyana 70/66 (52), Jayce 70/64 (54), Graves 60/49 (50), Lee Sin 54/40
  (50), Jarvan 53/36 (54), mean gap 15.8 to 12.5 points; Hecarim vs Viego 24/40 (56), Lee 31/29 (54), Jarvan 34/31
  (49), mean gap 12.1 to 10.4. Still missing on Viego's side, which would raise him: Q's second hit on the first attack
  after an ability (20% AD, heals 150% of it). Viego W's charge time isn't modeled either (no stun past 0.25 s).
- Practice tool: a few fights at fixed levels and items, recorded and turned into tests.

## Hand-picked numbers (listed 2026-12-04)

Every number in InvadeOrNot that wasn't read from the game files, the ability texts or the site's own data, with what
would replace it. "Estimate" numbers break the real-stats rule and should go; "choice" numbers are how the page is set up,
not claims about the game; "game rule" numbers come from the wiki and only need a check after patches.

| Number | Where | Value | Kind | Real source that replaces it |
|---|---|---|---|---|
| Level by minute fallback | `LEVEL_MINUTE` duel.js | 2 at 1:45 ... 18 at 33:00 | estimate (13-18 from live share of games) | timelines' `lm` (built, waits for the deploy) |
| Gold by 10:00 fallback | `GOLD_AT_10` duel.js | 3,500 | estimate | timelines' `gm` (built, waits for the deploy) |
| Recall times fallback | `RECALLS` duel.js | 3:36, 7:30, 11:00, +3.5 min | estimate | timelines' `rc` (built, waits for the deploy) |
| Pet stages | `PET_MINUTES` duel.js | Smite on champions 4:30, grown 11:00 | estimate | timelines: treats come from camps and takedowns; frames' `jungleMinionsKilled` (4 a camp) and kill events give the minute 15 and 35 treats are reached |
| Bel'Veth's Lavender | `countsAt` duel.js | 2.5 a minute from 1:30 | estimate | timelines: large camps (frames' jungle CS) plus 2 per takedown, per minute |
| Rune stacks | `opt` in duel.js | Legend 1 a minute, Dark Harvest a soul every 2 min, Conditioning from 12:00 | Legend/Harvest estimate, Conditioning game rule | match totals' rune values at game end (`perks` var1-3, e.g. Dark Harvest souls) over game length |
| Cast time | `CAST_TIMES` labels.js, engine.js `castTime` | wiki's cast time for Lee Sin, Hecarim, Talon, Viego, Graves, Kha'Zix, Jarvan IV, Qiyana, Xin Zhao, Kayn, Ekko, Nocturne, Wukong, Briar, Rengar, Elise, Cho'Gath (Q, W); 0.25 s for everyone else and for wasted steps | game rule (wiki, 2026-12-05) for those seventeen, estimate for the rest | the wiki's "Cast time" per ability, champion by champion (the game files don't match it, see Cast times) |
| Unstated CC length | `ccOf` duel.js | 1 s for a stop, 0.5 s for a knock, at most 2.5 s | estimate | the game files' durations per ability, where the text has no number |
| Unstated shield length | `SHIELD_SECONDS` duel.js | 2.5 s | estimate | the game files per ability |
| Opening from range | `DISTANCE` labels.js | Nidalee Q, Hecarim E at half way | estimate (the toggles show full range) | none in match data; stays a named assumption |
| Delayed effects | `DELAYS` labels.js | Ekko's W stuns and shields 3 s after the cast, as he walks straight in; Cho'Gath's Q hits and knocks up 1.127 s after its cast starts | game rule (wiki, 2026-12-05) for the delay; walking in at once is a choice | none: when he detonates it isn't in match data |
| Shaco's box | `TRAPS`, `DELAYS` labels.js | 10 shots 0.5 s apart, 2 s to arm | wiki and game text; first shot at once is assumed | none |
| Kindred's Wolf | `TRAPS`, `ZONES` labels.js | 8.5 s, 0.558 attacks a second + growth + 25% of her bonus | game files and wiki; first bite at once is assumed | none |
| Daisy and Zyra's plants | `SUMMONS` labels.js | attack speeds, Daisy's damage | game files and wiki; magic damage assumed for Daisy | none |
| Zed's shadows and Death Mark | `SHADOWS`, `DEATH_MARKS`, `REFUNDS` labels.js | seconds, share | ability texts; 0.95 s cast from the wiki | none |
| Skillshots that miss | `MISSES` labels.js | which ones | a choice: Cho'Gath's Q only | "Rupture lands" |
| Arrive-with timings | `CONDITIONS` duel.js | Rengar cast 2 s / 6 s before, Shaco's boxes 5 s before | choice | none: they describe the toggle |
| Shyvana's bar | `DRAGON` labels.js | full fury bar with R up, target stays 2 s in E's trail | estimate | timelines can't show fury; stays a named assumption |
| Bel'Veth on-hit shares | `ONHIT` labels.js | Q full share, piles not added to R | estimate (wiki silent) | practice tool |
| Smite, Ignite, Scorchclaw | `SMITE_DAMAGE`, `IGNITE`, `BURN` duel.js | 40 true; 50 + 20/level over 5 s, 40% cut; 5% max health over 4 s | game rule (wiki 26.12) | recheck each patch |
| Pet cost fallback | `jungleBuild` duel.js | 450 when items.json lacks it | game rule | items.json |
| Fight length | `SECONDS` duel.js | 30 s | choice | none |
| Head starts and levels shown | `HEADS`, `LEVELS` invade.js | -5 ... 5 s; levels 2-18 picks | choice | none |
| Games before a measured number counts | `LEVEL_MIN_GAMES`, `LEVEL_REACH` duel.js; `FEW` invade.js | 20 games, 90% reach; 30 games for a real win rate | choice | none |

Not listed: the labels.js tables' numbers that name a token in the ability text (`RECOVERS`, `HIDES`, `RAMPS`, `HELD`
and so on); their values come from the texts at the side's rank. Next to replace: the pet stages, and the cast times of the
junglers not yet in `CAST_TIMES`.

## Free tier

All computed in the browser from data the champion page already loads, plus the opponent's. Nothing new is stored,
apart from levels by minute if those are recorded from timelines (a small detail split, like `km`).

Decided (2026-12-03): one pair at a time, computed in the browser when the page opens. No precomputing all ~1,800
pairs per patch: the Worker's 10 ms CPU can't, the Durable Object's daily time is nearly used by the crawler, and the
page only ever shows one pair. An all-pairs grid, if wanted later, also runs in the browser (a few seconds).

## Bel'Veth's Lavender stacks (2026-12-04)

- Each stack is permanent attack speed: 0.1% at level 1, 0.05% more a level and 0.1% more from 6 and 11 (game files),
  0.7% at 9. One per large monster or large minion, two per champion or epic takedown.
- `countsAt(id, minute)` in duel.js estimates 2.5 stacks a minute from 1:30 (about two large camps a minute plus a
  takedown every few minutes): 21 at minute 10, so 14.7% bonus attack speed at level 9. The minute is the side's
  (jungleBuild's estimate for the level). BUFFS P1 is the per-stack buff, max 200, so the calculator can set it too.
- Live Master+ data (`duel-gaps.mjs 0 Belveth`), fights won before to after vs games won: Viego 11 to 14% (58%),
  Jarvan 11 to 16% (50%), Lee 16 to 19% (52%), Hecarim 17 to 29% (52%), Talon 23 to 27%, Graves 24 to 26%, Kha'Zix
  24 to 30%, Qiyana 23 to 30%. She still loses far too often: the next causes are in TODO.
- E's damage reduction (20-60% by rank, every damage type) and life steal (20-40%) for its 1.5 s: GUARDS gained `cut`,
  and her life steal is a guard's leech (it counts all her damage, but she only strikes while E lasts). Fights won:
  Viego 14 to 21%, Jarvan 16 to 20%, Lee 19 to 26%, Hecarim 29%, Talon 27 to 33%, Graves 26 to 34%, Kha'Zix 30 to
  34%, Qiyana 30 to 39%. Still losing at even starts up to level 13. Left out, on her side card: Q's four directions
  (each its own cooldown, shorter with attack speed, W refreshes one), so she casts one Q per cooldown instead of up to
  four; E's strikes are a fixed 6 at their lowest damage (more with attack speed, up to double at low health).
- Q's directions (wiki, 26.15): four charges, each back 16/15/14/13/12 s after its own dash (CHARGES `apart`), 4/3.25/
  2.5/1.75/1 s between dashes (`gap`, the data's cooldown), the refresh shortened by 0.2 ability haste per 1% bonus
  attack speed (`asHaste`; no cap found). W gives back one direction (RESETS on an ability with charges returns its
  latest charge). Before, Q was one 4-to-1 s cooldown: up to 12 dashes in 12 s at rank 5 instead of 4 or 5. Fights won
  fell 0-8 points (Viego 21 to 20%, Jarvan 20 to 17%, Lee 26 to 21%, Qiyana 39 to 31%): more accurate, not closer.
  Next suspects: E's strikes (fixed 6 at their lowest damage) and whether her passive's attack speed after a cast is
  timed or always on.
- E's strikes (wiki, 26.16: "up to 6 (+ 1 per 40% bonus attack speed)", was 33.3% before 26.16; each "increased by
  0% - 100%" with the target's missing health). LABELS E part 0 has `perAs: 40` (engine `timesOf`, rounded down, as
  the wiki gives no rounding; read at the cast) and `grow: 1` (read each quarter second while held, so later strikes
  hit harder). Held abilities (`during`) used the plain `times` before, so `perAs` is read there too. On-hit effects
  on the strikes (wiki: 12-24% of them) are not modeled. Fights won, before to after: Viego 20 to 23%, Jarvan 17 to
  20%, Lee 21 to 23%, Hecarim 24 to 27%, Talon 30 to 34%, Graves 30 to 39%, Kha'Zix 34 to 39%, Qiyana 31 to 40%.
  Next suspect: whether her passive's attack speed after a cast is timed or always on.
- Passive after a cast (game files: Ghosted and `SheenSpeedPerStack` attack speed for `SheenDuration` 3 s after any
  ability; the value is `lerp 0.2 0.2`, so a flat 20% at every level, not the 20-100% a level curve would give). Before,
  it was neither always on nor timed, so duels dropped it; now BUFFS P0 is `cast: "sheenduration"`, `by` Q W E R, like
  Lee Sin's Flurry without the attack limit. Ghosted (move speed through units) isn't modeled. Fights won, before to
  after (`duel-gaps.mjs 0 Belveth`): Viego 23 to 30% (58% of games), Jarvan 20 to 26% (50), Lee 23 to 30% (52),
  Hecarim 27 to 39% (53), Talon 34 to 37% (53), Graves 39 to 44% (49), Kha'Zix 39 to 40% (48), Qiyana 40 to 47% (44).
  Still 20-28 points under against Viego, Jarvan and Lee; next suspects: on-hit effects on E's strikes, W's knock-up
  and slow, and her Q's damage to the target only once per dash.
- R's passive piles up (2026-12-04). The text: attacks deal `FinalOnHitDamage` (2/4/6 + 3% bonus AD) true damage,
  "stacking infinitely". Sources (wiki-style pages and a patch-notes site; not checked in the game): an attack marks the
  target for 5 s, refreshed by each hit, and each hit on the marked target adds one more of that damage, so the nth
  attack in a row deals n times it. Before, every attack dealt it once. Engine part label `pile: 5` (nth hit while
  marked counts n times; an attack's repeat counts as the same hit); LABELS Belveth R part 0. Known-answer test in
  test/engine.test.ts. Fights won, before to after (`duel-gaps.mjs 0 Belveth`): Viego 30 to 36% (58% of games), Jarvan
  26 to 30% (50), Lee 27 to 34% (52), Talon 37 to 43% (53), Hecarim 39 to 46% (53), Kha'Zix 40 to 44% (48), Graves 44
  to 46% (49), Qiyana 47 to 50% (44). Not modeled: Q's dashes and E's strikes applying on-hit effects (sources say they
  carry R's true damage at reduced effectiveness), the cap against epic monsters (no duel need). Still 18-23 points
  under against Viego, Jarvan and Lee, losing every even start up to level 11.

- On-hit effects from Q and E (2026-12-04, wiki 26.16, `ONHIT` in labels.js, engine `onHit` objects). Q's first target
  takes on-hit effects and life steal and can crit; the page states no reduced share, so full is assumed (crit and Q's
  life steal are not modeled). E's strikes apply on-hit effects "reduced to 12% - 24%" by the target's missing health,
  R's true damage included; each quarter-second tick carries its share of the strikes. Whether either adds to R's pile
  isn't stated: assumed not (`stack: false`, they deal the pile as attacks built it). Known-answer tests in
  test/engine.test.ts. Fights won, before to after (`duel-gaps.mjs 0 Belveth`): Viego 36 to 43% (59% of games), Lee 34
  to 40% (52), Jarvan 30 to 39% (50), Talon 43 to 47% (53), Hecarim 46 to 53% (53), Kha'Zix 44 to 49% (48), Graves 46
  to 49% (49), Qiyana 50 to 56% (45, now 11 over). Still 12-16 points under against Viego, Lee and Jarvan, losing even
  starts up to level 9-11. Next suspects: W's knock-up and slow (no crowd control on her side), Q's crit, and whether Q
  and E strikes add to R's pile.

## Lee Sin's Q2 grows with missing health (2026-12-04)

- The text: Resonating Strike deals `RecastDamage` to `EmpoweredDamage` (= 2x) by the target's missing health. LABELS
  LeeSin Q part 1 (the recast's) has `grow: 1`, as Bel'Veth's E strikes do: 1.5x at half health, 1.9x at 10%. The
  gap on his side card is gone. The page test that showed a gap list used Lee; the sample data has no other jungler
  with a listed gap, so the list's rendering has no page test now (queued).
- Live Master+ data (`duel-gaps.mjs 0 LeeSin`), fights won before to after vs games won: Qiyana 73 to 74% (50), Jayce
  64 to 69% (52), Graves 63 to 66% (52), Nidalee 57 to 59% (45), Naafiri 51 to 57% (49), Jarvan 43 to 54% (50), Vi 43
  to 47% (51), Viego 50 to 53% (49). More accurate, but Qiyana, Jayce and Graves now sit 14-24 points over.

## Bel'Veth vs Viego, Jarvan IV and Lee Sin: what's left (2026-12-04)

- `scripts/duel-gaps.mjs` played each side's written combo, while the page (invade.js `compute`) plays `bestOrders`.
  It now calls `bestOrders` too, so its numbers are the page's. Fights won vs games won, after: Viego 46% (57),
  Jarvan 39% (51), Lee 40% (52), Qiyana 53% (45), Talon 47 (54), Kha'Zix 43 (48), Hecarim 56 (53), Graves 47 (49).
  Gaps of 12 points on 100-190 games are about 2.5 standard errors: real, but not large.
- Checked and ruled out: both sides' builds by level look like the champions' real ones (Viego and Bel'Veth both buy
  Hearthbound Axe, Rectrix, then Kraken); E's strike damage (10-18 + 12% AD, 6 at rank 1, ~12.5 after Viego's armor at
  level 3) matches the text; W's knock-up is in. The wiki (26.16) says nothing on whether Q's dash or E's strikes add
  to R's pile, so `stack: false` stays.
- Level 9, even start, vs Viego: Viego wins with 113 of 1,455 health after 6.4 s; Bel'Veth deals 1,516 (attacks 671,
  Q 598, E 152), Viego 1,485 (attacks 935, Q 355, R 101) and heals 174 on attacks. Fights this close flip on small
  effects, so no single ability explains the gap.
- Next cause (proposed, not decided): the fight share weights levels 2-18 equally, while Bel'Veth's game wins come from
  scaling: she wins every even start from level 11 (13 vs Lee) and loses every one before. Real games spend more fight
  time at some levels than others; weighting by that (from the levels-by-minute the site has) would test whether the
  gap is the model or the measure. Queued.

## Weighting the fight share by level (2026-12-04, decided: every level counts equally)

- "Fights won" counts the 10 table levels (2, 3, 4, 6, 8, 9, 11, 13, 16, 18) the same. Tried in `scripts/duel-gaps.mjs`
  only (the page is unchanged): each level weighted by the minutes spent at it, from reaching it to reaching the next
  table level, the two sides' level clocks (`levelMinutes`, from timelines) averaged; the last level runs to a cut-off
  (`END=30` default, `END=15` for the jungle-duel phase only).
- Live Master+ data, both ultimates up, 80 pairs (Bel'Veth, Lee Sin, Jarvan IV, Graves, Hecarim, Viego, Kha'Zix,
  Qiyana, Rengar, Wukong against their usual opponents). Gap = fights won - games won, in points:

  | Weighting | Mean | Mean size | RMS | Pairs closer than equal |
  |---|---|---|---|---|
  | Equal (now) | -0.5 | 14.0 | 17.2 | - |
  | Time at level, to 30 min | +1.2 | 15.2 | 18.5 | 37 of 80 |
  | Time at level, to 15 min | -1.9 | 15.8 | 18.7 | 29 of 80 |

- To 30 min fixes Bel'Veth's three: vs Jarvan IV 39 to 49% (real 51), Lee Sin 40 to 52 (52), Viego 46 to 56 (57).
  But it pushes her other pairs past the real rate (Qiyana 53 to 62 vs 45, Hecarim 56 to 69 vs 53), and overall the
  gaps grow. To 15 min makes them worse still (Bel'Veth vs Lee 26%).
- So Bel'Veth's gap was the measure, not the model, only for those three; neither weighting is better overall. The
  biggest gaps (Rengar's 30-45 points, Wukong vs Rengar +41, Hecarim vs Lee -29) don't move with any weighting: they
  are the model. Decided by Steven (2026-12-04): every level counts equally on the page; the 30-minute weighting stays a column in
  the script.

## Lee Sin's Q cooldown starts on Q1 (2026-12-04)

- Question: Lee's Q dealt 818 at level 9 vs Rengar in a 6 s fight because Q1 and Q2 both land twice. Is that right, or
  does the cooldown wait for Q2 (or the end of its 3 s window)?
- The files give only the cooldown (10/9/8/7/6) and `ReactivateTime` 3. The wiki's ability text says nothing; its
  patch history (V8.11, Sonic Wave, Safeguard and Tempest) says "Cooldown reduction now also applies for the duration
  of the reactivation time": the window is part of the cooldown, so the cooldown runs from Q1. Read from that note,
  not checked in the practice tool.
- The engine already does this (`spend` at the first cast; a recast takes only its cast time). Known answer
  (test/duel.test.ts): level 9, rank 5 Q, no haste, Q1 at 0, Q2 at 2.25 s, the next Q1 at 6.0 s, not 8.25 s. Nothing
  changed in the duels; Lee's 818 stands, so his edge over Rengar is elsewhere (Rengar's side, listed above).

## Conditions a jungler arrives with (2026-12-04, `CONDITIONS` in duel.js, engine `before`)

- Steven's call: important conditionals become toggles above the matrix instead of one fixed assumption. Each is per
  side, off by default, kept in the address (`xa=`, `xb=`), swapped with the sides, and dropped for a champion that
  doesn't have it. The usual-opponents check uses A's conditions only.
- A condition lists abilities cast `ago` seconds before the fight (engine `before`: they start on cooldown, an opening
  skips them until they're back, the clock casts them then) and whether each adds an empower stack.
- Rengar's Full Ferocity: Q, W and E (those learned) cast 2 s before, so 1 (the leap) + 3 = 4 stacks and his first
  ability after the leap is empowered, but only once its cooldown is back. Known answers: start 1 off, 4 on, 3 at level
  2 (two learned); a 10 s Q cast 2 s before comes back at 8.
- Live Master+ (`COND=ferocity duel-gaps.mjs 0 Rengar`, both sides): with the cooldowns paid, Full Ferocity loses more
  fights than arriving with 1: RMS gap 21.2 to 29.6 (Lee 23 to 17%, Viego 26 to 17%, Kha'Zix 43 to 21%). Free of the
  cooldowns it was 13.7, so the cost is what decides it; in game he stacks well before he arrives (longer `ago`) and
  Ferocity's out-of-combat decay isn't in the files.
- Wukong's Stone Skin stacked (2026-12-05, `buffs` in a condition, `max: 6` on BUFFS MonkeyKing P0): he comes straight
  from a camp with 5 Stone Skin stacks. The passive's text: bonus armor 4.5-10 (by level), increased by 100% for 5 s per
  hit he or his clone lands on a champion or jungle monster, up to 5 times; in a duel he hits about every second, so the
  stacks are kept up and count for the whole fight. P0 counts the base and the stacks (6); the calculator shows it as a
  0-6 stack count. Known answers: +25.74 armor at level 3 ((4.5 + 5.5 x 2/17) x 5), +35.44 at level 9; Lee's rank 1 Q1
  at 60 x 100/(100 + armor). Left out: the health regen (0.35% max health per 5 s, also x6), and stacks built in the
  fight when off (queued). Live Master+ (`COND=stone duel-gaps.mjs 0 MonkeyKing`), RMS gap 21.3 off to 33.4 on (Rengar
  74 to 90% of fights vs 47% of games, Hecarim 79 to 90 vs 50): he already wins too many fights, so off by default.
- Jayce's Shock Blast gated (2026-12-05, `parts` in a condition, needs E): every cannon Q goes through Acceleration Gate,
  dealing the text's EmpoweredDamage (1.4x) instead of Damage. The gate itself isn't cast: it has no cannon key in the
  combo (dropped after the swap), so its cast time isn't counted; its cooldown is since 2026-12-31 (below). The gate's speed boost isn't modeled. Known answer: level 6, Q3,
  no bonus AD, 162 to 226.8, x 100/200 against 100 armor = 81 to 113.4. Live Master+ (`COND=gate duel-gaps.mjs 0 Jayce`),
  RMS gap 12.9 off to 9.9 on (Lee 27 to 30% of fights vs 48% of games, Jarvan 31 to 36 vs 49, Talon 44 to 50 vs 43). Off
  by default like the other toggles, though it brings him closer.
- Aatrox's Q edges hit (2026-12-05, `parts` in a condition, needs Q; `CC_IF` in labels.js): the Darkin Blade's text knocks
  up only what its edge hits, but every Q knocked up (0.5 s) while dealing the plain damage. Now the knock-up comes only
  with the toggle (`CC_IF`: crowd control that needs a condition on), together with QEdgeDamage (1.75x, recasts 1.25x and
  1.5625x on top). Known answer: level 3, Q1, AD 67.375, vs Lee Sin's 42.6375 armor: 50.425, 63.03, 78.79 raw off, 1.75x
  on. Live Master+ (`duel-gaps.mjs 0 Aatrox`, 8 pairs): RMS gap 10.5 before, 6.7 with edge-only knock-ups (off), 22.5 on
  (Graves 83% of fights vs 52% of games, Qiyana 79 vs 48): off by default. Not modeled: edge hits cutting his passive's
  cooldown by 4 s (2 s for other hits; no passive cooldown is cut by hits except Umbra Blades), queued.
- Ambessa's Sweep middle (2026-12-05, `parts` in a condition with the new part label `ratio`, needs Q): Cunning Sweep
  deals full damage at its edge and the text's 50% (`calc_damage_1_min_ratio`) to everyone else; duels always counted
  the edge. `ratio` (engine.js partsOf) scales a part's terms by a plain number of the ability's. The toggle is the
  downside, the reverse of Aatrox's, because the edge fits the data better: live Master+ (`duel-gaps.mjs 0 Ambessa`,
  8 pairs) RMS gap 18.2 with the edge (time-weighted 14.9), 24.5 (22.5) in the middle; she already wins too few fights
  (Lee Sin 16% vs 53% of games, Talon 36 vs 57). Known answers (level 3, Q1, no items, vs Lee Sin 804.3 health, 42.6375
  armor): edge (40 + 4% x 804.3) x 100/142.6375 = 50.60, middle 25.30; Sundering Slam (50 + 4%) = 57.61 either way.
- Sylas' Petricite charged (2026-12-05, `stored` in a condition, engine `charges`): each ability cast stores a charge
  (max `passivecharges` 3) and each attack spends one to whirl for 130% AD + 30% AP magic damage instead of a plain
  hit. Duels counted none at the start; the toggle starts him with 3, as straight off a camp he cleared with spells.
  The charges' lifetime (a few seconds out of combat) isn't in the text and isn't modeled. Known answers (level 3, no
  items, vs Lee Sin 42.6375 armor, 35.02 magic resist): whirl 1.3 x 65.425 x 100/135.02 = 62.99, plain 45.87; his combo
  (E Q W) whirls attacks 1-4 off and 1-5 on, as E's first charge lands on a full store. Live Master+ (2026-12-31, 8 pairs):
  RMS gap 18.7 off, 18.3 on; off by default, too small to change that.
- Naafiri's Q recast and Q from range (2026-12-05, `RECASTS` Naafiri, `keep` in a condition). Darkin Daggers had no
  recast entry, so every Q dealt the first cast, the bleed and the recast's missing-health damage and heal at once, and
  the combo's second Q waited out the 9-7 s cooldown. Now the first cast deals 35-55 + 20% bonus AD and the bleed (still
  all at the cast, as before), and the recast (the combo's next Q while Q cools) deals 30-80 + 40% bonus AD grown to
  double by missing health and heals 55-115 + 45% bonus AD. The recast's "remaining bleed" isn't added again
  (simplification: the whole bleed came with the first cast) and its window isn't checked (queued: recast windows).
  The toggle "Q from range" lands the first cast and bleed at the start (cast 1 s before, from 900 range) with the
  recast open; `keep` leaves the recast where her combo has it instead of first as Lee's Q2, since a recast at the start
  heals nothing at full health. Known answers (level 3, Q1, no items, vs Lee Sin 804.3 health, 42.6375 armor): first
  cast 35 x 100/142.6375 = 24.54 twice (hit and bleed); on, the recast after W (22% of 57.95 AD as bonus) =
  (30 + 0.4 x 12.749) x (1 + 49.08/804.3) x 100/142.6375 = 26.11 at 0.25 s; off, it comes at 0.5 s, Q again at 9 s
  (8 s on). Best orders, no items, even start, Lee/Jarvan/Viego/Graves/Kha'Zix/Talon at levels 3 and 6: on is never
  worse; it flips Jarvan at 6 and Viego at 3 to Naafiri. Live Master+ (2026-12-31, 8 pairs):
  RMS gap 13.8 off, 21.6 on (Talon 67 to 76% of fights vs 38% of games), so it stays off by default.
- Kindred's 4 Marks (2026-12-04, `counts` in a condition): sets the abilities' "stacks" counter `{64290302}` to 4,
  read by buffs (abilityBuffs) and parts (simulate's `stacks`) alike; off, duels count 0 Marks as before. Known answers:
  Q's attack speed 35% to 55%, E's pounce 5% to 7% of missing health, W's bites 1.5% to 5.5% of current health. Four is a
  round mid-game count, not measured; the range Marks give (75 at 4) isn't modeled, as duels don't model range.
  Live Master+ (2026-12-31, 8 pairs): RMS gap 32.9 off, 28.1 on; she still wins only 20-37% of fights vs 47-59% of games,
  so Marks are not the main cause.
- Kindred's Wolf, Q in his territory and E's pounce (2026-12-31, `TRAPS`, `ZONES`, `SWINGS`, `CAST_TIMES`, `LABELS`). W counted one bite;
  Wolf attacks for 8.5 s at his own pace: 0.558 a second, +2.7% a level, +25% of her bonus attack speed (game files,
  kindredwolf.bin.json). His bites go on through her stuns, and their current-health share shrinks with the target. Inside the
  territory Q's cooldown is 4-2 s, not 9, and casting W cuts one already running to that; W's haste counts only once the
  8.5 s are over (all wiki). Q resets the attack timer and Q and W have no cast time (wiki). E's damage came with the cast; it is Wolf's
  pounce on her third attack, in the calculator too. Live Master+ (8 pairs), RMS gap: 32.9 to 7.9; with 4 Marks 28.1 to 10.5,
  so the toggle stays off by default.
  Assumed: Wolf's first bite lands as W is cast and he levels with her; both sides stay in the territory; Q's 4 s of attack
  speed doesn't speed Wolf up. Left out: her range and kiting, W's passive heal (47-81 on an attack at full stacks), and R's 4 s
  in which nobody dies (its heal still lands at the cast, not at the end).
- Hecarim's Full charge and Nidalee's Long javelin (2026-12-04, `distance` in a condition): the opening cast's share of
  the way from minimum to maximum damage, over DISTANCE's halfway. Hecarim runs in from afar and lands E fully charged;
  Nidalee opens with a javelin from full range (1,300 units). Known answers (level 1, rank 1, 0 resists): Hecarim's E 45
  to 60, Nidalee's first Q 148.75 to 227.5, her next one 70 either way. Live Master+ (`COND=charge duel-gaps.mjs 0
  Hecarim`, `COND=longthrow ... Nidalee`), RMS gap over the usual 8 opponents: Hecarim 14.6 to 14.3, Nidalee 12.3 to 12.4.
  Both stay off by default: too small to change the default, and not every fight opens from range.
- The distance share is armed by its own ability's first cast (2026-12-05, part label `arm`): before, it landed with the
  side's first damage of any kind, so Hecarim's plain Q with E learned dealt the charge's extra as "E first hit". Now it
  lands with the first damage after that cast, once. Not modeled: E cast, then Q before E's attack lands would still
  carry it on Q (combos cast E then attack). Known answer: level 1, Q1 E1, actions ["Q"]: no E damage.
- Shaco's Boxes set (2026-12-04, `set` in a condition, engine `set`): two Jack in the Boxes set in the bush before the
  fight, the last 5 s before (W's cooldown is 15 s, the trap lasts 40 s, so two fit). Both go off when Shaco's clock
  starts, before his opening, taking no time: each deals W's single-target hit and fears for W's length (the fears
  overlap; tenacity shortens them as any cc). W starts on cooldown as with `cast` and is back 10 s in; the opening skips
  it until then. Known answers (level 3, rank 1, no AP, vs Lee Sin level 3): two hits of 25 x 100/(100 + MR) at 0, a
  0.5 s fear, Lee's first act at 0.5 (his W shield moved from 0 to 0.5); with no attacks W is cast at 0, 0 and 10.
  Left out: the boxes go off on Shaco's clock, so with the other side's head start they wait for it (in game a box goes
  off as soon as the enemy walks in). Off by default: boxes are set only when Shaco picks the fight's spot.
- Shaco's box fires for 5 s (2026-12-31, `TRAPS` and `DELAYS` in labels.js). One shot was counted; the wiki has one every
  0.5 s for the text's 5 s, so 10. The shots after the first go on by themselves, through Shaco's own stuns. A box cast in
  the fight arms for 2 s first ("armtime"), so its fear and shots come 2 s later; boxes set before have armed already.
  Assumed: the first shot comes as the box goes off (not stated), and the enemy neither kills it nor walks out of its range,
  which favours Shaco. Live Master+ (8 pairs), RMS gap: 48.2 to 22.0; with Boxes set, 40.1 to 22.3 (he then wins 59-89% of
  fights vs 46-61% of games, two whole boxes being a lot, so the toggle stays off). Still low without it: Lee Sin 19% of
  fights vs 61% of games, Jarvan IV 19 vs 49. His clone is next.
- Shaco's clone (2026-12-31, `CLONES` and `DELAYS` R in labels.js). Hallucinate's explosion, mini box and fear landed with
  the cast; the text says the clone detonates when it dies, after 18 s at most, so they now come 18 s after the cast. Until
  then the clone deals 60% of each of Shaco's attacks and their on-hits, from 0.5 s after the cast, through his own stuns.
  Assumed: the enemy never attacks the clone (killing it would bring the explosion early), it keeps Shaco's attack pace, and
  one shot of one mini box is counted (three appear; how long they fire isn't stated). Live Master+ (8 pairs), RMS gap: 22.0 to 26.2, as the free explosion
  at the start had flattered him; with Boxes set 22.3 to 18.6. Kept because it is the ability's rule, not because it fits
  better. Next: his attacks from behind.
- Shaco from behind (2026-12-31, `crit` in a condition): a toggle, as a duel has no facing. The attack after each Deceive
  crits for the text's multiplier (1 + 60% of bonus crit damage: 1.6x), Deceive's own damage included, over the average
  crits already counted, and adds Backstab's 20-35 (+20% bonus AD). Left out: Backstab's own crit, its magic damage on E, attacks
  into the back of a feared enemy, and the clone's. Live Master+ (8 pairs), RMS gap: 26.2 to 22.4; with Boxes set, 18.6 to
  19.3. Off by default, like the others. Lee Sin still beats him in 84% of fights (39% of games) without the boxes.
- Rengar's Ferocity, Q ready (2026-12-04, a second Rengar condition, excludes Full Ferocity): Q, W and E cast 6 s
  before (Q's cooldown is 6-4 s), so Q is back at the start and his first Q, right after R's leap or the bush leap,
  is the empowered one; W and E stay on cooldown (E 10 s, W 16-10 s). Known answer: level 9 (Q5 W1 E2 R1), no attacks:
  empowered Q at 0.25 s (after R's 0.25 s cast), E not before 4 s, W at 10 s. Live Master+ data (`duel-gaps.mjs 0
  Rengar`), RMS gap off 19.0, Full Ferocity (2 s before) 28.1, Q ready 13.5: Lee 23/19/34% (real 55), Viego 26/20/33
  (53), Qiyana 30/23/44 (53), Jarvan 31/20/30 (48), Hecarim 31/27/44 (44), Kha'Zix 49/23/43 (53). Full Ferocity at
  2 s is worse than none, because every ability starts on cooldown for the first seconds; queued to reconsider. Not
  known from the files: how long Ferocity lasts out of combat (no decay value in the passive's text), so 6 s is assumed
  short enough to keep it.
- Bel'Veth's true form (2026-12-04, `buffs` and `need` in a condition): she ate a Void Coral before the fight. BUFFS
  Belveth R0 gives R's max health (100/250/400 + 1.5 bonus AD + 1.5 AP) and total attack speed (6/13/20%, engine
  `asMult`, multiplying total attack speed before the cap); the condition turns R0 on and adds 1 Lavender (P1), only
  with R learned. True form lasts 45 s, longer than any duel, so it holds the whole fight. Known answers (level 9, R1, no
  items, 10 Lavender): health 1,287.7 to 1,387.7, attack speed 0.7169 to 0.7649, unchanged before R. Left out: the
  25/75/125 range (duels don't model range); "ultimate down" removes R's rank, so it also drops true form, though in
  game the form outlasts R's cooldown; the 3 s attack speed after a cast (P0, a timed buff) adds after the multiplier.
  Live Master+ (2026-12-31, 8 pairs): RMS gap 14.9 off, 11.6 on. Off by default still: it needs a Void Coral.
- Evelynn's Demon Shade (2026-12-04, `empower` and `armed` in a condition): she arrives after 4 s without attacking or
  casting, as an invader usually does. Her first E is empowered: it deals part 1 (80/120/160/200/240 + 4% + 2.5% per 100
  AP of max health, magic) instead of part 0 (60-180 + 3% + 1.5% per 100 AP); later Es are plain, since taking champion
  damage keeps her out of Demon Shade (engine empower `gain: 0`). From 6 (R learned) Demon Shade also camouflages her, and
  leaving it arms Sudden Impact at the start. Known answers (level 9, E1, 1,000-health target, 0 MR, no runes): E hits 120
  then 90 with the toggle, 90 and 90 without; Sudden Impact armed at level 9 only, not at 3. Left out: the empowered E's
  dash arming Sudden Impact before 6 (the rune's cooldown would then matter), the E's move speed, Demon Shade's healing.
  Live Master+ (2026-12-31, 8 pairs): RMS gap 13.5 off, 14.8 on (time-weighted 14.3 and 12.3): about even, so it stays off.
- Kayn's Darkin Slayer (2026-12-04, `form`, `parts` and `drain` in a condition): he arrives transformed into Rhaast.
  Q deals part 1 (65% AD + 6% + 3.5% per 100 bonus AD of max health, per hit, twice) instead of part 0; R deals part 1
  (15% + 0.1% per bonus AD of max health) instead of part 0; Q, W and R heal the passive's 25% (+5% per 100 bonus health,
  read with the side's stats) of the physical damage dealt to champions, R 75% more for its own heal. Engine: ability
  parts now take `drain` like on-hit ones. Bug fixed with it: `ccOf` read "Darkin Slayer: Additionally Knocks Up" as a
  1 s knock-up on every Kayn's W; a paragraph headed by a `FORM_ONLY` form now counts only when a condition takes that
  form. Known answers (level 9, Q5 W1 R1, no items, 90.242 AD, 2,000-health target, 0 armor): off Q 390, W 85, R 150, no
  healing; on Q 357.31 healing 89.33, W 85 healing 21.25, R 300 healing 300. Not checked: whether Rhaast's Q heals and
  hits twice (read as per hit) and whether R's damage also gets the passive's 25% (counted). At level 9 with no items the
  form loses more to Lee Sin than blue Kayn (Lee ends on 261 health vs 160): base Q's 195 per hit beats 65% AD + 6% of
  max health until bonus AD comes, as in game, where he transforms mid-game.
- Kayn's Shadow Assassin (2026-12-04, `burst` and `excludes` in a condition; engine `burst`): he arrives as blue Kayn's
  transformed form. For 3 s (`PAmpDurationAss`) from his first hit, each attack and ability also deals 20-40% by level
  (`KaynAssBonusDamage`, level 9: 29.41%) of what it dealt, as magic damage (mitigated by magic resist, not amped again);
  casting R starts the window over, as R "refreshes The Darkin Scythe's Cooldown on exit". The bonus hit rides with its
  cast's queue in the duel, so stuns and silences hold it back with the ability. The two forms exclude each other: switching
  one on switches the other off. Known answers (level 9, Q5 W1 E2 R1, no items, 0 armor and MR): Q 390 physical + 114.71
  magic; in an 8 s fight (E 0, Q 0.5, W 1.77, R 3.03, Q 5.56) bonus hits land at 0.25-2.78 and 3.03-5.56, none at 6.57 or
  7.84. Left out: W cast while moving and longer ranges (W, R), E's slow immunity, the 8 s
  out-of-combat rule (the duel starts out of combat). R's damage landed on the cast (changed 2026-12-31).
  E's cooldown (2026-12-04, `cdTo` in a condition): 10 s at every rank (`AssassinCDReduction`, before haste) instead of
  21-13 s, so his E heal comes again at 10 s in a long fight (known answer: E2, no haste: 19 s off, E at 0 and 10 in a
  12 s fight on).
  Live data (2026-12-04, `duel-gaps.mjs 0 Kayn`, 8 pairs, master+): RMS gap 15.0 with no form, 21.2 with Shadow
  Assassin, 28.8 with Darkin Slayer. Assassin fixes Lee Sin (-22 to 0), Viego (-9 to +15 over) and Jarvan IV (-11 to +19
  over) but pushes Talon, Hecarim and Qiyana to +28-30; Darkin Slayer puts every pair over (Hecarim +46). Both forms are
  applied at every level, 2 to 18, though he only transforms after enough fights (usually around level 6-9), so the
  low-level cells count a form he can't have yet: likely the main cause. Left as a toggle (off by default, as decided).
- Kha'Zix's evolved Q (2026-12-04, `learned` and `cdLess` in a condition): Evolved Taste Their Fear, his usual first
  evolution at 6. On an isolated target (every duel) its cooldown is `Effect4Amount` = 45% shorter, cut from the base
  cooldown before haste: 4 s to 2.2 s. `learned: "R"` keeps it when "ultimates down" takes R's rank away, since an
  evolution stays (Bel'Veth's `need` doesn't). Known answers (level 9, Q5 W1 E2 R1, no items, no haste): Q at 0, 2.2,
  4.4 in 5 s (0 and 4 off); 4 s at level 3 (R not learned). Live Master+ (`COND=evolvedq duel-gaps.mjs 0 Khazix`, his
  side only), fights won vs games won: Jarvan 36 to 54 (53), Viego 37 to 54 (53), Lee 40 to 54 (52), Graves 49 to 54
  (55), Naafiri 33 to 43 (44), but Talon 53 to 71 (47) and Hecarim 49 to 70 (47); RMS gap 10.9 to 12.4 (equal levels),
  17.2 to 12.2 (time-weighted). Left out: the evolved Q's range, the other evolutions (W's 3 spikes rarely all hit one
  champion; E's reset needs a takedown; R's longer stealth), and that he evolves Q only at his first R point.
- Kha'Zix's Unseen Threat and evolved R (2026-12-04, `SET_UP` and `RECASTS` in labels.js, `recasts` and `more` in a
  condition; engine `on: "first"` parts with `attack` and `start: false`, recast `rearm`). Bug found: his passive's
  magic hit was a cast part of P, which is never cast, so Unseen Threat never landed in any duel. Now it lands on his
  first attack after each R and after R's recast (invisible again), 22-155 by level + 50% bonus AD (level 9: 78), and
  not at the start: arriving unseen from fog isn't counted (no R, no proc, so nothing before 6 or with the ultimate
  down). R has one recast that deals nothing and re-arms it. Evolved R (toggle, needs R): a second recast, and "R AA"
  added to the end of his combo with the ultimate, so three procs. Known answers (level 9, Q5 W1 E2 R1, no items, 0 MR,
  combo R E Q AA W AA R AA Q): 78 at 0.75 s (R, E, Q at 0.25 s each) and 78 at 3.28 s; evolved, a third 78.
  Live Master+ (`duel-gaps.mjs 0 Khazix`), fights won before to after vs games won: Jarvan 36 to 46 (54), Viego 37 to 49
  (52), Lee 40 to 49 (52), Graves 49 to 54 (55), Naafiri 33 to 46 (45), Qiyana now 54 (47), but Talon 53 to 70 (47) and
  Hecarim 49 to 59 (48); RMS gap 10.9 to 10.0 (equal levels). With evolved R (`COND=evolvedr`): 8.7 (Talon 64, Graves
  47, Naafiri 39); evolved Q and R together: 11.2. Evolved R lowers some pairs because the combo's last Q, still on
  cooldown, takes 0.25 s as if it were a recast before the third R (queued). Left out: the evolved stealth's length, R's
  move speed, and Sudden Impact armed by leaving stealth.
- Lee Sin's Q1 landed (2026-12-05, `landed` in a condition, engine `open`): Q1 cast 1 s before from range goes off at
  the start like a set trap (cooldown running since then), and Q's recast is open: the combo's first Q is dropped and
  the next (Q2) moves to the front, since Q2's window is 3 s; the side card shows the combo so. With no combo the clock
  casts the open recasts at 0. Known answers (level 3 mirror, rank 1, no items): Q1 42.06 (60 x 100/142.64) and Q2
  44.26 (grown by the 5.2% Q1 took of 804.3) both at 0; the next Q1 at 9 s. Live Master+ (`COND=q1 duel-gaps.mjs 0
  LeeSin`): RMS gap 11.4 to 19.0, every pair up 4-12 points (Graves 61 to 71%, Viego 56 to 69%); a free opening Q is
  worth that much, so it stays a toggle, off by default. The 1 s is a round number (Q1 flies 1200 range at about
  1800/s plus its cast). Not modeled: Q2's 3 s window anywhere (a reordered combo can recast it later).
- Graves' Full Grit (2026-12-05, `buffs: { E0: 8 }` in a condition; `BUFFS.Graves.E`, off unless set): 8 True Grit
  stacks, each `armorperstack` armor (7-19 by E's rank) and `mrgrant` magic resist (half that), held the whole fight,
  since any hit on a non-minion refreshes them (4 s) and he hits about every second. For a fight at a camp he was
  clearing; walking in from afar they drop. E stays ready (his attacks cut its cooldown 0.5 s a bullet while clearing).
  Known answers (level 3, E rank 1): +56 armor, +28 magic resist; Lee Sin's rank 1 Q1 deals 60 x 100/(100 + armor).
  Live Master+ (`COND=grit duel-gaps.mjs 0 Graves`): RMS gap 6.8 to 28.6, every pair up 14-45 points (Talon 51 to 96%,
  Lee Sin 43 to 63%); fully stacked is the best case, so it stays a toggle, off by default. Not modeled with it off:
  the 2 stacks each E toward a champion gives in the fight (no timed `give` in the duel yet; queued).
- Viego's Charged W (2026-12-05, `opens` and `charged` in a condition): he charges Spectral Maw out of sight while
  walking in and opens with it. The combo's first W moves to the front ("E Q AA W AA" to "W E Q AA AA") and stays first
  when orders are tried (as Rengar's leap); that first W stuns for `MaxStunTT` (1.25 s) instead of `Stunduration`
  (0.25 s), which every W reads otherwise, as one cast in a fight has no time to charge. Known answers (level 3, Q1 W1
  E1 vs Lee Sin level 3, 12 s): stuns at 0 (1.25 s) and 8 (0.25 s), Lee Sin's first hit not before 1.25 s. Live Master+
  (`COND=chargedw duel-gaps.mjs 0 Viego`): RMS gap 13.7 to 17.2, every pair up 2-10 points (Hecarim 67 to 76%, Jarvan
  IV 49 to 59%, Lee Sin 46 to 54%); off by default. Not modeled: the charge's longer dash and self-slow, charging W in
  the fight (cast time stays none). No page test: Viego isn't in the sample data (the toggles' rendering is tested
  with Lee Sin's).
- Talon's Rake thrown (2026-12-05, `thrown` in a condition): he opens with Rake from range; both its hits (out and
  back) go off at the start like a set trap, W's cooldown running since 1 s before, and the combo's first W is dropped
  ("W AA Q AA" to "AA Q AA"; with R "Q AA AA R AA Q AA"), so his first attack comes at 0 instead of after W's 0.25 s.
  Both hits at 0 is a simplification (the blades come back about a second later). Known answers (level 3, rank 1, no
  items, vs Lee Sin level 3, 42.64 armor): 35.05 and 42.06 (50 and 60 x 100/142.64) at 0, the next W at 8 s (9 s
  cooldown). Live Master+ (`COND=rake duel-gaps.mjs 0 Talon`): RMS gap 16.0 to 13.2 (Qiyana 34 to 43% of 54, Kha'Zix
  39 to 43% of 53, Rengar 37 to 41% of 45, Lee Sin 27 to 30% of 49); off by default. Talon still wins too few fights
  (27-49% vs 45-54% of games; queued). The 1 s is a round number like Lee's Q1.
- Talon's Q in melee (2026-12-05, `SET_UP.Talon`): duels have both in range, so Q is the critical strike ("if used in
  melee range": (65-145 + bonus AD) x (1.5 + bonus crit damage)) instead of the leap's 65-145, and its heal (9-55 by
  level) and cooldown refund come only with a kill, which ends the duel; before, every Q healed. Known answer (level 3,
  rank 1, vs Lee Sin level 3): 97.5 x 100/142.64 per Q, no Q heal. Live Master+ (`duel-gaps.mjs 0 Talon`): RMS gap 16.0
  to 13.4; with Rake thrown 13.2 to 8.9 (Lee Sin 30 to 36% of 49, Jarvan IV 31 to 36% of 50, Qiyana 43 to 47% of 54).
  A Q from range (the opener) would deal the leap's damage; not modeled, as no combo opens with it.
- Qiyana's Q from range (2026-12-05, `thrown` in a condition): her enchanted Q has the longer range, so she can open
  with it. It goes off at the start like Talon's Rake (cast 1 s before, cooldown running) and the combo's first Q is
  dropped ("E Q W AA Q" to "E W AA Q"; with R "E R AA W Q"). W still makes Q ready again, so she casts as many Qs; what
  changes is timing: the refreshed Q comes at 0.25 instead of 0.5 and her next round at 7 s instead of 7.25. Known
  answers (level 3, rank 1, no items, vs Lee Sin level 3, 42.64 armor): 49.08 (70 x 100/142.64) at 0. Chosen over an
  element toggle: Ice's root stops nothing when both start in range, and R already uses its longest stun (1 s), so
  neither would move a result. Live Master+ (`COND=qthrown duel-gaps.mjs 0 Qiyana`): RMS gap 10.5 to 13.5 (Lee Sin
  36 to 46% of 49, Hecarim 53 to 64% of 47, Talon 64 to 69% of 46); off by default. The 1 s is a round number.
- Jarvan IV's flag planted (2026-12-05, `thrown` and `planted` in a condition): he planted his Demacian Standard
  before the fight (to come over a wall or from a bush), so it hits no one. E goes off at the start for its effects on
  him only (engine `planted`: no damage, heals or shields; its timed 20% attack speed starts at 0), its cooldown
  running since 1 s before, and the combo's first E is dropped ("E Q AA W AA" to "Q AA W AA"; with R "Q AA R AA"). Q
  knocks up either way (its text), and both stand in range, so the flag's reach isn't modeled. Known answers (level 3,
  rank 1, no items, vs Lee Sin level 3): no E hit at 0 (off: 80 x 100/(100 + MR)), the same attack times, the next E
  between 11 and 12 s (12 s cooldown from -1). Simplification: the aura lasts 8 s from 0, not 7 from the planting.
  Live Master+ (`COND=flag duel-gaps.mjs 0 JarvanIV`): RMS gap 13.3 to 9.8 (time-weighted 13.5 to 12.8): Viego 60 to
  47% of 47, Hecarim 66 to 56% of 50, Graves 61 to 56% of 52, but Qiyana 60 to 43% of 55, Lee Sin 47 to 41% of 49;
  off by default (it is the flag spent, a cost, not his usual opener).
- Hecarim's Rampage stacks (2026-12-05, `ramped` in a condition): he comes from clearing a camp with 3 Rampage stacks,
  his last Q 2 s before. Engine `ramped: { Q: { n, ago } }` puts n stacks (capped at RAMPS max) on before cooldowns are
  read, lasting the ramp's 8 s minus ago (6 s into the fight; hits refresh them as usual); Q's cooldown runs from -2, and
  with 3 stacks it is 4 - 2.25 = 1.75 s, so Q is ready at the start. The combo is unchanged. Known answers (level 3,
  rank 1, no items, no bonus AD so 3% a stack, vs Lee Sin level 3, 42.64 armor): first Q 42.06 (60 x 100/142.64) off,
  x 1.09 = 45.85 on; Qs 1.75 s apart on, 3.25 then 2.5 s off. Live Master+ (`COND=rampage duel-gaps.mjs 0 Hecarim`):
  RMS gap 13.2 to 14.0 (time-weighted 12.4 to 15.6): Lee Sin 24 to 33% of 53, Jarvan IV 33 to 47% of 50, Viego 40 to
  51% of 55 come closer, but Sylas 46 to 64% of 45, Graves 53 to 66% of 50, Talon 59 to 71% of 55 overshoot; off by
  default. The 2 s is a round number (a Q on the camp just before walking over).
- Nocturne's Umbra Blades (2026-12-05, `cool` in LABELS, `unlocked` in a condition): it never went off in duels before
  (16 plain attacks in 12 s). Now the passive's two parts share a cooldown read from its numbers (12 s, and
  `aachampmonstercdr` 3 s off per attack that isn't Umbra, as duels are against champions). Its attack deals 120% AD in
  place of the normal hit (`on: "instead"`, its `TotalDamageNoCrit` so `critMult: 0`) and heals 13-32 by level + 30% AP.
  Engine `cooling: { P: s }` is the seconds left at the start (0 when left out, as in the calculator). Duels start it
  just used on the camp (12 s left), so the 4th attack is Umbra (12 > 9 > 6 > 3 > ready), then every 4th; the toggle
  "Blades ready" (`unlocked: ["P"]`) has it on the first attack, then every 4th. The Umbra attack itself takes nothing
  off. Known answers (level 3, rank 1, no items, vs Lee Sin level 3): Umbra on attacks 4, 8, 12 off and 1, 5, 9 on;
  1.2x the plain hit; heal 13 + 19 x 2/17 = 15.24; with every attack critting, Umbra stays 1.2 AD. Live Master+
  (`duel-gaps.mjs 0 Nocturne`), RMS gap equal 17.4 to 17.4 (time-weighted 19.9 to 19.3; 17.5 / 18.9 with Blades ready):
  Lee Sin 17 to 23% of 49, Viego 21 to 29% of 46, Jarvan IV 30 to 33% (40 ready) of 43 come closer, but Jayce 64 to 74%
  of 50, Hecarim 53 to 63% of 45, Kha'Zix 51 to 59% of 48 overshoot. Toggle off by default.

- Master Yi's Double Strike ready (2026-12-05, `primed: { P: 3 }`, engine `primed`): attacks already counted at the start
  toward a slot's every-nth parts, at most one short (Double Strike's 4th attack). Yi arriving straight from a camp keeps
  3 stacks (they last 4 s, refreshed by attacks: wiki value as remembered, not in the game files), so his first attack
  strikes twice, then every 4th; off, none and the 4th. Known answers (level 3, rank 1, no items, vs Lee Sin level 3):
  attack 48.16 (68.69 AD x 100/142.64), second strike 24.08 on attacks 4, 8 off and 1, 5 on. Live Master+
  (`duel-gaps.mjs 0 MasterYi`), RMS gap equal 18.7 to 19.4 with it on (time-weighted 15.2 to 15.5): Yi already wins too
  many fights against Hecarim (81% vs 49% of games), Talon (73% vs 46%) and Kha'Zix (69% vs 46%). Toggle off by default.

- Xin Zhao's Determination ready (2026-12-05, `primed: { P: 2 }`): the every-3rd count is Xin's own (the text says "every
  third Attack", not marks on a target), so it carries from a camp: 2 counted, his first attack adds 15% AD (levels 1-5)
  and heals 2% max health; off, the 3rd attack does. Whether the count runs out between camp and fight isn't in the game
  files, hence a toggle. Known answers (level 3, rank 1, no items, vs Lee Sin level 3): 0.15 x 67.425 x 100/142.64 = 7.09
  on attacks 3, 6 off and 1, 4 on; heal 0.02 x 776.35 = 15.53 (at 0 it heals nothing, he is still full). Live Master+
  (`COND=determination duel-gaps.mjs 0 XinZhao`): RMS gap equal 14.1 to 12.6 (time-weighted 14.5 to 14.2): Viego 39 to
  46% of 50, Jayce 69 to 64% of 61 come closer; Lee Sin stays far off (26 to 29% of fights vs 51% of games). Seen: Q's
  knock-up lands at the cast (0.29 s), not on the third empowered attack (queued). Toggle off by default.

- Sejuani's Frost Armor (2026-12-05, GUARDS `linger`, CONDITIONS `rested: ["P"]`): her passive's 10 + 75% bonus armor
  and magic resist come after 12 s (fewer by level) without damage from champions or large monsters, so it depends on
  where she arrives from: off a large camp it's down (off, as before), from out of combat it's up as the fight starts.
  Wiki (2026-12-05): it "lingers for 3 seconds after taking damage", so the engine ends it 3 s after her first hit taken
  (that hit and any within the 3 s count it). Not modeled: its slow immunity, and the passive's 10% max health on her
  first attack against a target she stunned. Known answers (plain sides, 30 armor, 10 from the guard): a 60 AD attacker's
  hits at 0 and 1.667 deal 60 x 100/140, later ones 60 x 100/130; with a 2 s head start for Sejuani, hits at 2 and 3.667
  are armored, 5.333 is not. Live Master+ (`COND=frost duel-gaps.mjs 0 Sejuani`): RMS gap equal 31.9 to 33.1
  (time-weighted 36.4 to 37.1): only Jarvan IV comes closer (79 to 77% of 57); Graves 94 to 99% of 63 and Sylas 67 to 71%
  of 54 move away. Sejuani already wins far too often (Qiyana and Talon 91% of fights vs 44-45% of games: queued).
  Toggle off by default.

- Diana's Moonsilver ready (2026-12-05, `primed: { P: 2 }`): "Every third Attack cleaves" counts Diana's own attacks, so
  it carries from a camp: 2 counted, her first attack cleaves for 20 + 5 per level (+10/15/25 at 7/12/17) + 50% AP
  magic damage; off, the 3rd attack does. The 3.5 s the count lasts between attacks is the wiki value as remembered, not
  in the game files, hence a toggle. Of the other every-nth parts, Vi's W and Ekko's passive count hits on the target and
  Skarner's Q counts its own cast's attacks, so none carries from a camp. Known answers (level 3, rank 1, no items, vs Lee
  Sin level 3, 35.02 MR): cleave 30 x 100/135.02 = 22.22 on attacks 3, 6, 9 off and 1, 4, 7 on. Live Master+
  (`COND=moonsilver duel-gaps.mjs 0 Diana`): RMS gap equal 16.5 to 16.9 (time-weighted 19.8 to 21.5): Lee Sin 17 to 21%
  of 47, Viego 31 to 37% of 47, Jarvan IV 41 to 47% of 50 come closer; Graves 69 to 73% of 48, Hecarim 63 to 69% of 45,
  Sylas 59 to 63% of 50 move away. Lee Sin is the big miss either way (queued). Toggle off by default.

- Crowd control on the nth empowered attack (2026-12-05, `ccOf` `nth`): a stop whose sentence names "the first ...
  fifth Attack" lands on that one of the cast's empowered attacks (engine hits that spend a charge carry `left`), before
  the slot's next cast, on the attack queue; none in time, none at all. Only Xin Zhao's Q among casts ("The third Attack
  also Knocks Up"); Sejuani's and Nautilus' passives match the words but aren't casts. Known answers (level 3, rank 1, no
  items, vs Lee Sin level 3): Q at 0.29 s, its 15 x 100/142.64 = 10.52 hits at 1.47, 2.95, 4.42 s, knock-up 0.75 s at
  4.42 (was 0.29). Live Master+ (`duel-gaps.mjs 0 XinZhao`): RMS gap equal 14.1 to 12.7 (time-weighted 14.5 to 12.3);
  Lee Sin still 27-29% of fights vs 51% of games, Hecarim 61% vs 44%.

- Nidalee's javelin landed (2026-12-05, `thrown: ["Q"]`, ago 1): her javelin hits as the fight starts, so the target is
  Hunted from 0 for 4 s and the combo goes on as "R W E Q" (Pounce back in the Hunted cooldown, Takedown 30% stronger).
  The javelin keeps the halfway distance unless "Long javelin" is on too. Known answers (level 6, Q3 W1 E2 R1, no items,
  0 MR dummy): javelin 110 + (357.5 - 110) / 2 = 233.75 at 0 and no human Q in the opening; Pounces 2.5 s apart; Takedown
  sooner than without it. Live Master+ (`COND=hunted duel-gaps.mjs 0 Nidalee`), RMS gap equal 11.4 to 10.7
  (time-weighted 12.2 to 10.2): Jarvan IV 43 to 50% of 52, Viego 44 to 49% of 55, Qiyana 50 to 53% of 53 come closer,
  Graves 57 to 60% of 49 and Jayce 63 to 67% of 57 move away; Hecarim stays 74% of 51. With both javelin toggles 14.1
  (overshoots). Toggle off by default.
- Nunu's Snowball rolled (2026-12-05, `opens`, `distance` and `charged` in a condition, no new engine piece): he rolls W
  in from afar and opens with it, so the first W deals its full damage (the text's 0.333 x it up close) and knocks up for
  `maximumstunduration` 1.25 s (0.5 s up close); later Ws land up close. Off, W stays in the combo's 8th step at its
  minimum (no `DISTANCE` default for him). Known answers (level 3, W1, no AP, vs Lee Sin level 3): 180 before magic resist
  at 0 (59.94 off), knock-up 1.25 s at 0 (0.5 s off); "W E E AA Q AA E AA AA". Live Master+ (`COND=snowball
  duel-gaps.mjs 0 Nunu`, 8 pairs): RMS gap equal 24.3 to 13.2 (time-weighted 21.0 to 14.9): Jarvan IV, Talon, Hecarim,
  Graves now within 7 of their games; with a head start (timed) he overshoots by 8-16. Toggle off by default.
- "Between X and Y" in one tag (2026-12-05, `partsOf` in engine.js, every champion): Sion Q and R, Vi Q and Veigar R
  write both ends inside one damage tag ("between @Min@ and @Max@"), which was read as one part adding both (Sion's
  rank-1 Q 120 + 1.6 AD, 238 at 73.9 AD, instead of 59.56). Now, as with "X to Y", the lower end counts and the upper
  is offered as another part (`most`); "and" without "between" still adds up. Live Master+ (`duel-gaps.mjs 0 Sion Vi`,
  16 pairs) RMS gap 33.4 to 23.5: Sion 44.4 to 28.9 (still wins too many: Lillia 100% of fights vs 43% of games,
  Hecarim 86 vs 46, Qiyana 81 vs 51), Vi 15.8 to 16.0 (now loses too many: Wukong 17 vs 48, Lee Sin 24 vs 49; before,
  she beat Sylas 80 vs 46). Uncharged Q keeps its 1.25 s knock-up (the text's low end, a 1 s charge) at the minimum
  damage (no charge): named assumption, a 1 s charge would add a third of the way to the maximum.
- Sion's Charged Smash (2026-12-05, `opens`, `distance` and `charged` in a condition; `charged` now also takes plain
  seconds): he charges Q out of sight for 2 s and opens with it: full damage (`maxdamagetotal`) and a 2.25 s knock-up
  (the text's top, written as a number); later Qs land up close (minimum, 1.25 s). Known answers (level 3, Q1, 73.9 AD,
  vs Lee Sin level 3): 178.68 before armor on Lee's full armor (off: 59.56 after E's 25% shred), knock-up 2.25 s;
  "Q E W AA AA W". Live Master+ (`COND=smash duel-gaps.mjs 0 Sion`, 8 pairs): RMS gap 28.9 to 39.1, since he already
  wins too many fights; toggle off by default.
- Vi's Charged Q (2026-12-05, `opens` and `distance`): she charges Vault Breaker on the way in (1.25 s) and opens with
  it at full damage (`maxdamagetooltip`, 2.5x the minimum); later Qs are released at once (minimum). The knock-back
  stays 0.5 s (the text gives no length; charge changes only distance). Known answers (level 3, Q1, no bonus AD, vs Lee
  Sin level 3): 100 before armor (40 off). Live Master+ (`COND=vault duel-gaps.mjs 0 Vi`, 8 pairs): RMS gap 16.1 to
  16.2 (time-weighted 16.4 to 17.3): Wukong 17 to 23% of fights (48% of games), Lee Sin 24 to 30 (49), Viego 34 to 40
  (49), but Sylas 61 to 73 (46), Talon 44 to 57 (43), Qiyana 41 to 53 (41). Toggle off by default.
- Fiddlesticks' Crowstorm from afar (2026-12-05, `opens` and a new `channeled`): he channels R out of sight (1.5 s,
  `channeltime`, the HELD `before`) and blinks in with it, so the opening R's channel is skipped and the crows start as
  the fight does; later casts (none within a duel: 80-140 s cooldown) still channel. Known answer (level 6, R1, vs Lee
  Sin level 6): the crows' first hit 1.5 s sooner, the same damage. Live Master+ (`COND=crowstorm duel-gaps.mjs 0
  Fiddlesticks`, 8 pairs): RMS gap 11.9 to 14.7 (time-weighted 17.5 to 20.9): Jarvan IV 54 to 61% of fights (40% of
  games), Hecarim 57 to 66 (45), Lee Sin 46 to 53 (47). He already wins at 6+ at an even start; toggle off by default.
- Rek'Sai's Fury and Full Fury (2026-12-05, EMPOWER `attacks` and a condition `full`): Fury is 25 a hit up to 100,
  and at 100 Furious Bite deals 120% as true damage instead. Before this her E was always the plain physical bite. Now
  each attack and each E gains one of 4 stacks (an empowered E spends them); her W's unburrow damage has no parts yet
  and doesn't count, and burrowed Q isn't in her combos. Fury drains a few seconds out of combat, so in-fight Fury
  starts at 0; the toggle (off by default) starts it full, as when she comes straight from a camp. Known answer (level
  3, E1, no items, vs Lee Sin level 3): on, the first bite is 84 true (1.2 x 70); off, three attacks leave it 70
  physical before armor and the next bite is 84. Live Master+ (`duel-gaps.mjs 0 RekSai`, 8 pairs): RMS gap 18.3 before
  to 13.8 with in-fight Fury (time-weighted 18.1 to 13.6), 11.3 with Full Fury on (10.0). Still B at every level vs
  Jarvan IV (36% of fights vs 56% of games) and Lee Sin (33 vs 48): next suspect, W's unburrow hit and knock-up.
- Rek'Sai arrives burrowed (2026-12-05, `BURROWED` in labels.js): her combos ("Q W AA Q AA AA E AA") cast Q and W
  before she can attack, so they are the burrowed forms: up to the first W, Q is Prey Seeker (50-170 + 25% bonus AD +
  70% AP magic) and W is Un-burrow (30-130 + 80% AP magic, 1 s knock-up); after it Q and W are the unburrowed ones.
  Before this W was Burrow, which deals nothing, and the opening Q was the attack-speed buff. Burrowing again mid-fight
  isn't modeled: Burrow (no damage, can't attack) is never cast, so she surfaces once. The order search keeps Prey
  Seeker and Un-burrow first. Fury from them (25 each) isn't counted yet: in EMPOWER `by` they would be empowered too.
  The duration reader now takes "for @X@s" as seconds (it wanted "seconds"), which also gives Skarner's E stun 1.1 s
  and R suppression 1.5 s (were the 1 s default) and Rek'Sai's knock-up 1 s (was the 0.5 s default for knock-ups).
  Known answer (level 3, Q1 W1 E1, vs Lee Sin level 3, 35.02 MR): Prey Seeker 50 x 100/135.02 = 37.03 at 0,
  Un-burrow 30 x 100/135.02 = 22.22 at 0.25 with a 1 s knock-up. Live Master+ (`duel-gaps.mjs 0 RekSai`, 8 pairs):
  RMS gap 13.8 to 11.0 (time-weighted 13.6 to 12.5); Jarvan IV 31 to 47% of fights (56% of games), Lee Sin 29 to 39
  (48); now too high vs Rengar (64 vs 47) and Graves (61 vs 45).
- Zac's quick E and Slingshot from afar (2026-12-05, `CC_SECONDS` in labels.js and the condition `slingshot`): the text
  says E knocks up "for up to 1 second"; the wiki (2026-12-05): 0.5 s, 1 s only when charged over 1 s, damage the same
  at any charge. Up close in a duel he releases it at once, so every E now knocks up 0.5 s; the toggle (off by default)
  opens with E charged out of sight, 1 s. Holding each E 0.9-1.3 s in front of the target (HELD before) was tried and
  dropped: it charges every later E too (RMS 34.5). Known answers (level 3, E1, vs Lee Sin level 3): 60 magic damage at
  the same time either way, knock-up 1 s on, 0.5 s off and for later Es. Live Master+ (`duel-gaps.mjs 0 Zac`, 8 pairs):
  RMS gap 30.1 with a 1 s E anywhere to 32.0 (time-weighted 29.4 to 31.2), 35.2 with the toggle on: pinned first, E's
  knock-up and Q's then overlap, where the best order without it is Q W E (Q's crowd control, then E's). Still far off:
  Lee Sin 9% of fights vs 58% of games, Viego 11 vs 55, Jarvan IV 16 vs 49, Lillia 80 vs 45.
- Rek'Sai's Fury from Prey Seeker and Un-burrow (2026-12-05, EMPOWER `feed`): casts in `feed` gain a stack like any
  hit but are never empowered themselves (in `by` they would have been). Her burrowed openers now give 25 Fury each, so
  with two attacks after them her first Furious Bite is already at full Fury: 50 + 3 attacks = 125, kept at 100. Known
  answer (level 3, Q1 W1 E1, no items, vs Lee Sin level 3): toggle off, the first bite is now 84 true (was a 70
  physical one); with W unlearned (no burrowed openers) it stays plain and the next is 84. So the Full Fury toggle now
  changes little when W is learned. Live Master+ (`duel-gaps.mjs 0 RekSai`, 8 pairs): RMS gap 11.0 to 10.7
  (time-weighted 12.5 to 12.4); Rengar 64% of fights vs 47% of games and Graves 61 vs 45 are unchanged.
- Ekko's chronosphere and Sphere placed (2026-12-05, `DELAYS` in labels.js, `thrown` toggle): his W stunned 2.25 s
  and shielded at its cast; in game the sphere forms 3 s after it (wiki) and he walks in to detonate it. Now its crowd
  control and shield land 3 s after the cast; a cast set before the fight (`set`, `thrown`) has already waited, so its
  effects land as the fight starts. The toggle (off by default): W launched 3 s before, from out of sight, so the
  stun and shield come at 0 and his combo goes on without W (E and Q 0.25 s sooner). Known answers (level 3, W1, no
  AP, vs Lee Sin level 3): 2.25 s stun and 100 shield at 3 s off, at 0 on. Live Master+ (`duel-gaps.mjs 0 Ekko`, 8
  pairs): RMS gap 18.1 to 13.5 (time-weighted 21.1 to 13.1) with the delay; 19.1 (22.3) with the toggle on. The toggle
  reads worse partly because his shield runs out while Lee is stunned and can't hit him (Lee Sin 47 to 39% of fights
  vs 53% of games): walking in at the best moment isn't modeled.
- Cho'Gath's Rupture and Rupture from range (2026-12-05, `DELAYS` and `CAST_TIMES` in labels.js, `thrown` toggle):
  his Q hit and knocked up at the start of its cast, with a 0.25 s cast. In game (wiki, 2026-12-05) it takes a 0.5 s
  cast and the ground erupts 0.627 s after it, so its damage and 1 s knock-up now land 1.127 s after the cast starts
  (`DELAYS` now moves a cast's own ability hits too, not only its crowd control and shields); W's cast is 0.5 s too.
  The toggle (off by default): Q cast 1.127 s before from out of reach (950 range), so it hits and knocks up as the
  fight starts and his combo goes on without it. Known answers (level 3, Q1 W1 E1, no items, vs Lee Sin level 3,
  35.02 magic resist): off, 59.25 magic (80 x 100/135.02) and the knock-up at 1.127, his first attack at 0.5, the
  next Q at 7.127; on, both at 0 with his first attack, the next Q cast at 4.873 lands at 6. Live Master+
  (`duel-gaps.mjs 0 Chogath`, 8 pairs): RMS gap 19.4 to 16.3 (time-weighted 21.5 to 18.6) with the delay; 20.2
  (20.7) with the toggle on. Not modeled: Q's 60% slow after the knock-up. Lee Sin still wins 74% of fights vs 46%
  of games.
- Karthus' Requiem: its channel and Requiem from afar (2026-12-05, `HELD` Karthus R before 3 s, `channeled` toggle, off
  by default): R hit at once mid-combo. Its text says "channels for 3 seconds, then deals" (a plain 3, no number to
  read), so mid-fight it now holds him still for 3 s (Defile keeps ticking) before landing. The toggle, as Fiddlesticks'
  Crowstorm: channeled out of sight and opening the fight, it lands at the start. Known answers (level 6, Q1 W1 E1 R1,
  no items, vs Lee Sin level 6, 40.1 magic resist): on, 200 x 100/140.1 = 142.8 with his first hits; off, cast after
  Q, W, Q (charges) at 1.25, it lands at 4.25 with W's 25% shred up: 200 x 100/130.1 = 153.8. Live Master+
  (`duel-gaps.mjs 0 Karthus`, 8 pairs): RMS gap 23.2 before, 29.2 with the channel (time-weighted 25.7 to 33.1); 24.0
  (26.9) with the toggle on. He already won too few fights (Qiyana 31% vs 55% of games, Lee Sin 27 vs 51, Kha'Zix 40
  vs 60); the channel is truer, so the gap is left for the next cause (queued). Not modeled: Requiem reaching anywhere
  (a fight's first seconds only).
- Taliyah's Threaded Volley and Worked Ground (2026-12-05, `LABELS` Taliyah Q times 2.6, `EMPOWER` Taliyah with
  `cdLess`, `worked` toggle with `full`, off by default). Her Q counted one rock; its text: 5 rocks, the ones after the
  first on the same enemy 60% weaker, so 1 + 4 x 0.4 = 2.6 rocks on one target (all five assumed to land up close).
  A cast on Worked Ground hurls the boulder instead (1.8x one rock, "@WorkedGroundCDR*100@% less Cooldown": 50%, read
  from the text) and consumes it; rocks leave it. A duel stays in one place, so her Qs alternate rocks, boulder, rocks
  (EMPOWER max 1: rocks gain the stack, the boulder spends it; the engine's new `cdLess` cuts an empowered cast's
  cooldown, a plain one takes the full one). The toggle, "Worked Ground": she fights where her Q already hit (her camp),
  so the first Q is the boulder. Known answers (level 3, Q1, no AP, vs Lee Sin level 3, 35.02 magic resist): off, rocks
  at 0.5 for 2.6 x 55 x 100/135.02 = 105.9, boulder at 7.5 (7 s) for 1.8 x 55 = 73.3 after resists; on, boulder at 0.5,
  rocks 3.5 s later (4.03, after an attack), then a boulder 7 s after the rocks. Live Master+ (`duel-gaps.mjs 0
  Taliyah`, 8 pairs): RMS gap 51.4 before, 34.9 after (time-weighted 51.3 to 32.9); 36.0 (34.4) with the toggle on.
  She still wins 6-40% of fights vs 49-55% of games (Lee Sin 6 vs 53): queued. Not modeled: the boulder's 20-40% slow
  (slows aren't), walking off the Worked Ground mid-fight, rocks missing at range.
- Lillia's Swirlseed lobbed (2026-12-05, `thrown` toggle, off by default): E lobbed from range as she comes in (cast 1 s
  before, 12 s cooldown running) lands as the fight starts and leaves the combo ("AA Q AA W AA E AA AA Q" to "AA Q AA W
  AA AA AA Q"; at 6 "E R W Q" to "R W Q"). Level 3 vs Lee Sin: 60 magic x 100/135.02 = 44.44 at 0 instead of 3.39 s.
  Live Master+ data (`COND=seed duel-gaps.mjs 0 Lillia`), 8 pairs: RMS gap 47.4 off, 46.5 on. Either way she wins 0-13%
  of fights vs 48-57% of games (every even level B): Dream Dust (her passive's max-health burn on every ability),
  Prance's move speed and her kiting are the first things to check. Queued.
- Elise's Cocoon landed from range (tried 2026-12-05, not added): as a `thrown` E it stuns at 0 with the same 1.6 s and
  only saves E's 0.25 s cast, since her combos already open with E; vs Lee Sin level 3 the fight ended the same. Not
  worth a toggle until distance (walking in while he's stunned) is modeled.
- Elise's Spiderlings (2026-12-05, `SWARMS` in labels.js, and the `spiderlings` toggle, off by default): before, they
  did nothing. Game files (CommunityDragon elise.bin.json and elisespiderling.bin.json, read 2026-12-05): 10/20/30/40
  (R rank) + 15% AP magic per attack, 0.665 attacks a second (not scaled), 0.346 s windup, up to 2/3/4/5 stored. Rule
  used: each human Q, W and E cast stores one (her text: ability hits; every ability hits in a duel), each swap to
  Spider Form summons all stored, and they attack until she swaps back (then they're gone). Their attacks run on their
  own clock as damage over time: her being stunned doesn't hold them. Assumed: no penetration, and the other side never
  kills them (80+ health; nothing targets pets yet). The toggle stores the cap before the fight; her combo's E W Q fill
  3, so it only adds one from 11 and two from 16. Level 3 vs Lee Sin: swap at 0.94, 2 x 10 x 100/135.02 = 14.81 at
  1.28, 2.79, 4.29, 5.79; she swaps back at 6.38 to cast Q, which stores one for the next swap (9.38). Live Master+
  data (`duel-gaps.mjs 0 Elise`), 8 pairs: RMS gap 50.1 before, 38.8 now, 33.9 with the toggle; she still wins 6-34% of
  fights vs 47-60% of games. Next to check: her spider form attacks (passive's magic damage and heal, off in LABELS).
- Skarner's Open ground (2026-12-05, `parts` and `noCc` in a condition, needs E): Impale deals its damage and stuns
  only when it slams the target into a wall ("Colliding into a wall with an enemy in tow"); duels always counted the
  pin. Whether a wall is near is uncertain, so it is a toggle. Known answer (level 3, E1, no items, 792.25 health, vs
  Lee Sin's 42.6375 armor): 30 + 6% x 792.25 = 77.535 x 100/142.6375 = 54.36 and a 1.1 s stun at 0.5; on, nothing.
  Live Master+ (`duel-gaps.mjs 0 Skarner`, 8 pairs): RMS gap 22.5 pinned, 24.0 in the open (Lee Sin 3% vs 1% of fights,
  56% of games, either way; without him the pin fits better, Jarvan IV 30 vs 19% of 50). Decided by measurement: the pin
  stays the default and "Open ground" is the toggle (off by default, as every toggle), the opposite of Aatrox's edges.

## Passives that every ability applies (2026-12-05, `PROCS` in labels.js)

- Passive parts fired only when "P" itself was cast, which never happens: Lillia's Dream Dust was read from her text
  but never landed. `PROCS` lists passives whose own parts land with each ability hit (by: the slots), as hits and
  heals keyed "P". Lillia: 5% (+1.25% per 100 AP) max health magic damage over 3 s and 6-90 (by level, + 5% AP) healed
  over that time against champions, applied by Q, W, E and R.
- Refresh: a new application within 3 s (the text's duration) refreshes the last, so its remaining burn is lost. The
  burn and heal are counted when applied, each one adding only the time since the last (a whole one after 3 s or
  more). Level 3 vs Lee Sin (804.3 health, 35.02 MR): first Q at 0.31 burns 29.78 and heals 13.29; W at 1.85 adds
  29.78 x 1.54/3 = 15.28 and heals 6.82.
- Live Master+ data (`duel-gaps.mjs 0 Lillia`, 8 pairs): RMS gap 47.4 to 33.0 (time-weighted 34.2). She now wins 6-40%
  of fights vs 48-57% of games, still B at every even level vs Wukong, Lee Sin, Viego and Jarvan IV. Next to check:
  W's center hit (3x, 240 at rank 1; the duel counts the edge's 80), Prance's move speed and her kiting.
- W center hit (2026-12-05, toggle `center`, off by default): Watch Out! Eep!'s center takes 3x (240 at rank 1; the
  edge 80). Whether she lands the center is uncertain, so it is a toggle, not an assumption. Level 3 vs Lee Sin: W 177.75
  instead of 59.25. Live data (`COND=center duel-gaps.mjs 0 Lillia`): RMS gap 33.0 to 17.3 (time-weighted 34.2 to 21.3);
  Wukong 6 to 23% (57% of games), Lee Sin 10 to 29% (52), Hecarim 40 to 63% (48). Default asked under Needs Steven.

## Lasting abilities counted as one hit (2026-12-31)

All 46 junglers' texts were searched for things that last or repeat, beside what a duel counts, after Shaco's box and
Kindred's Wolf turned out to count once. Damage over time ("x a second for y seconds", "over y seconds") was already whole.

- **Ivern's Daisy and Zyra's plants (`SUMMONS`).** Daisy dealt nothing; a plant hit once. Both now attack by themselves for
  their whole life, through their owner's stuns. Daisy: 45 s, 0.975/1.0875/1.2 attacks a second, 70/100/130 + 15% AP, and
  every third attack the text's shockwave (90/140/190 + 50% AP, 1 s knock-up, 3 s apart). Plants: 0.8 attacks a second for
  8 s, half damage while an earlier one stands, one per Q and E. Also Ivern: his Brush's magic damage on every attack (he
  fights in it), and E's second shield dropped (only when its burst hits nobody). Live Master+ (8 pairs each), RMS gap: Ivern 52.3 to 36.3, Zyra 48.2 to 33.4.
  Assumed: Daisy's hits are magic; the enemy never attacks Daisy or a plant. Left out: R's enraged plants (+50%), more
  than one seed per cast, Zyra R's knock-up 2 s late, Ivern E's burst 2 s late. Both win games through their team too, which
  a 1v1 can't show, so part of the gap may stay.
- **Zed (31.4 to 7.9).** Four things were missing. His shadows repeat Q for full damage while they stand (`SHADOWS`: W 5 s,
  R 7.5 s; not E, whose text says extra slashes add no damage). Death Mark repeats 25/40/55% of the physical and magic
  damage he deals in its 3 s, landing with its own AD damage as it ends (`DEATH_MARKS`), and he is untargetable for its
  0.95 s cast (`HIDES`, wiki). His passive lands on targets below half health, once per 10 s. E takes 3 s off W
  (`REFUNDS`); W and E take no cast time. Assumed: every shuriken hits; the repeat is of damage after resists (the wiki
  stores it before them: the same for physical damage).
- **Cho'Gath E (26.2 to 36.9, worse).** It empowers his next three attacks and resets the attack timer, as its text and
  the wiki say; it counted once, with the cast. Kept because it is the rule: he already won too often, and the likely cause is
  Rupture, which always lands here though it erupts 1.1 s after the cast (queued). The 6 s limit on the three attacks isn't modeled.
- **Ekko W's passive (17.1 to 19.4)**: his attacks on targets below 30% health deal its missing-health damage.
- **Ambessa E (18.9, unchanged)**: strikes twice, as she dashes out of it by her own choice.
- **Aatrox W's second hit**: depends on the enemy staying 1.5 s, so it is the toggle "Chains pull" (off by default;
  15.1 off, 14.9 on). The pull itself isn't a stop.

RMS gap of every jungler before this section's fixes: Ivern 52, Zyra 48, Skarner 34, Elise and Zac 33, Nunu and Sejuani 32,
Zed and Udyr 31, Taliyah 30, Lillia 28, Shaco and Cho'Gath 26, Briar 25, Karthus 24, Nocturne and Wukong 22, Jarvan IV and
Shyvana 21, Zaahen 20, the other 25 under 20 (Kindred lowest, 8).

## Rupture misses unless it is set to land (2026-12-31)

Cho'Gath's Q erupts 1.127 s after its cast starts, and the duel had it hit every time. Whether it hits depends on the
fight, so it is a toggle, "Rupture lands", off by default like Aatrox's Q edges (`MISSES` in labels.js: the cast still
takes its time and cooldown, but deals nothing and stops no one). "Rupture from range" lands its opening one either way.
Options: always landing (was; RMS gap 36.9), landing without the knock-up (33.1), knocking up without damage (32.2), missing (26.0).
Also fixed: R healed him 80/120/160 on the cast, the max health of a Feast stack, which only a kill gives (`ISOLATED`).
Every jungler's counted heals, shields and damage were checked for "kill" or "takedown" conditions; he was the only one.

RMS gap, live Master+ (8 pairs): 25.1 by default (mean about +17), 36.0 with Rupture landing, before both 36.9. So Rupture was
only part of it. He still wins too many against Talon, Hecarim and Kha'Zix (+34 to +39), who in games can leave his
reach; the duel keeps both in range. Not counted either way: Feast stacks he already has (up to 6 from monsters, 80-160 health each, and E's +0.5% each), which would make him stronger.

## Hail of Blades ends after its attacks (2026-12-31)

Why Cho'Gath beat Talon, Hecarim and Kha'Zix so often: the rune's 90% attack speed counted for the whole fight (1.30
attacks a second at level 4, others 0.71). Its text and the wiki: three attacks against a champion, one more for each
attack reset (at most two), gone 3 s after the last one. Now so in fights and calculator combos (`hail` in effects.js); its
true damage lands on those attacks only. Assumed: the 10 s cooldown runs from the first fast attack (the wiki doesn't
say). The calculator's stats panel still shows the attack speed while it is up.

RMS gap, live Master+ (8 pairs each): Cho'Gath 25.1 to 19.3 (36.0 to 30.1 with Rupture landing), Master Yi 15.0 to 10.2; no
other jungler's usual page takes it. The other runes and items with a switch were looked over: only Yun Tal's Flurry is likewise
counted for the whole fight by default (queued). Left for Cho'Gath: too few wins against Lee Sin and Jarvan IV (-31, -26),
still too many against Talon and Kha'Zix (+26, +20).

## Passives that never landed (2026-12-31)

Why Skarner lost to Lee Sin: his passive's damage was read from its text but nothing set it off, as with Lillia's (above).
All 46 junglers' passives were then checked for parts that never land in a duel. Numbers from the texts, rules from the wiki.

- `PROCS` now also takes attacks ("A"), stacks, healing back and a cooldown. When a new application refreshes a burn, what
  the last one had left is taken off, so it is the plain burn over the time it ran; the last one is counted whole.
- **Skarner**: at three hits, 5-9% max health over 4 s, kept up by attacks, Q's attacks, W and E. **Briar**: bleed over 5 s,
  +25% a stack up to five, healing 25% of it before resists. **Vi**: a
  10% max health shield on Q, E or R, 16-12 s cooldown, 4 s off per Denting Blows. **Nunu**: 20% attack speed, always on.
- **Sejuani**: 10% max health on her first hit after E or R stuns. That showed her E coming far too often: no frost for 8 s
  after it is spent (wiki, and PerChampionCD in the game files), `lock` in `NEEDS`. Without the lock she was at 45.3.
- **Zac's goo** is a toggle, "Goo picked up" (off by default): he has to reach each chunk and the enemy can step on it. One a cast (R drops up to four).
- Not counted: Wukong's regeneration (0.35% max health per 5 s, up to 2.1%: too small to matter), Rek'Sai's burrowed
  healing, Evelynn's Demon Shade, Ivern's groves. Zaahen: next section.

RMS gap, live Master+ (8 pairs each), before to after: Vi 11.5 to 13.7, Nunu 32.4 to 29.9, Sejuani 31.8 to 27.6, Zac 33.1
unchanged, 16.2 with goo; worse: Skarner 34.3 to 36.1 (Lee Sin 13 to 37% of fights, 58% of games, but he already
beat Shaco, Qiyana and Hecarim too often, mean gap now +28), Briar 24.7 to 30.9 (mean +27). Kept: these are the rules.

## Zaahen's Determination, Sejuani's bola (2026-12-31)

- **Zaahen's stacks** (`GROWS` in labels.js, `grows` in the engine): 1.5-2.8% (by level) of his attack damage a stack, doubled
  at 12, one for each strike (attack, Q, E, R; W two), 5 s refreshed by hits (wiki). The share is taken of total attack
  damage without the stacks' own. Simplified: they'd all go at once after 5 s; the game drops them over a few seconds.
- **His revive** is a toggle, "Revive ready" (off by default: 300-120 s cooldown). Dying at 12 stacks he is back 4 s later
  with 30-75% health, once a fight. Both sides wait those 4 s, their cooldowns too, like the other untargetable times.
- Also his: R's passive 10-30% armor penetration (in the calculator too) and R healing 33% of its damage. Not counted: 50%
  damage reduction while R is cast, and E's edge (1.5x + max health damage).
- RMS gap, live Master+ (8 pairs): 20.0 to 18.8, 24.3 with the revive (he already wins too often against Hecarim and Graves).
- **Sejuani's R** dealt both its numbers. The wiki has one replacing the other: 125-175 and a 1 s stun, or 200-400 and 1.5 s
  once the bola flew 425 units. Up close is the default; "Bola from afar" opens with the larger. RMS gap 27.6 to 25.5, 24.8 from afar.

## Why Briar and Skarner won too often (2026-12-31)

Rules from the wiki, numbers from the texts; each in its own small table in labels.js.

- **Briar's E** landed at once, as a full charge into a wall with its stun. Now she charges for 1 s (`HELD`; 35% less damage
  taken and the heal meanwhile), which ends W's and R's frenzy (`ENDS`), and it deals its own damage only. "Wall behind"
  (off by default) adds the wall's damage and the 1.5 s stun. Skarner's wall stays on by default: he steers into it.
- **Briar's R** stunned its target; the text says enemies "who are not her prey" flee. What it does give was missing: W's
  attack speed (`ALSO`), 20% of her attack damage as resists and 10-20% life steal until either dies or she casts E.
- **Her casts cost** 5% of her current health, and her healing grows by up to 40% (more with bonus health) as she loses it (`BLOOD`).
- Snack Attack is the next attack itself, so the one after waits a full swing (`STRIKES`); her Q resets the attack timer.
- **Skarner's R**: 0.75 s to wind up, then 1.5 s dragging, when he can't attack; he attacked straight through. **His Q's**
  cooldown starts again with each empowered attack (`RESTARTS`). On his side, its 20-40% attack speed and attack reset now count.
- RMS gap, live Master+ (8 pairs): Briar 30.9 to 20.5 (34.6 with a wall every time), Skarner 36.1 to 35.8 (33.3 in the open).
- Left for Skarner (mean +28): he is a tank against assassins and skirmishers who stand still and trade: 1,997 health at
  level 6 with his usual two Giant's Belts, against 1,104 for Hecarim and Qiyana. The duel has no kiting or walking away.

## Games won can't grade the duels (2026-12-31)

Started as "do tanks win too many stand-still fights?". Every jungler against its usual opponents, live Master+ data, both
ultimates up: 330 different matchups, median 106 games.

| | RMS distance from real games won |
|---|---|
| The model's fights won | 21.4 |
| Always saying 50% | 5.9 |
| Pure luck, had we known every true rate | 5.2 |

- **No link**: correlation of fights won with games won -0.06 (weighted by games -0.07, 95% -0.17 to 0.04). Where the model
  says 80% or more of fights, real games are 50.2% (16 matchups); under 20%, 51.5% (39 matchups).
- **Why**: real jungle matchups hardly differ. Beyond luck they spread about 3 points around 50%, the model's fights 20.
  A game is ten players and 25+ minutes; who wins a stand-still 1v1 barely shows in it.
- **So an RMS gap says nothing about whether a duel is right.** It falls whenever fights get closer to even. Every "RMS gap"
  and "fights vs games" above this section is to be read that way. The changes themselves stand: they follow the
  texts, the wiki and the game files, not the gap.
- **Tanks**: the model does favor health (correlation of its fights won with effective health 0.46) and melee (-0.38 with
  range). Whether real fights do too can't be told from games won.
- Softening the result (a share by health left instead of win or lose) brings the RMS gap down to 6.6, still with no link
  to the real rates. It would only look better. Not done.

**Proposed (not confirmed): count real 1v1 kills between the two junglers.** A kill of one jungler by the other with no
assists, from the match timelines the crawler already fetches (66% of jungle games: 104,991 of 159,474, from 748 for Zaahen;
median jungler 2,000). Options:

| Option | For | Against |
|---|---|---|
| Solo kills per matchup in the jungle row (recommended) | a real fight result, no extra Riot requests or rows | needs a deploy and some weeks; how often they happen is unknown; includes ganks on a hurt jungler and fights that end with someone walking away don't count |
| The same, only at equal levels | closest to the table | far fewer kills |
| Per jungler, not per matchup | enough kills soonest | hides matchups |
| Keep games won | nothing to build | measures nothing, see above |

Plan: store kills and deaths per opponent and level gap (behind, even, ahead), a few keys on rows already written; compare per
jungler first, per matchup once there are 30 or more. Until then, take work from the rules (texts, wiki, game files) only.

## Armor that builds up, Graves' E, recast windows (2026-12-31)

- **`PLATES`**: resists that grow during the fight. Wukong's Stone Skin: 4.5-10 armor for each attack or ability that lands
  (his clone's too), 5 times, 5 s. Graves' True Grit: 2 stacks an E (he dashes at a champion), 7-19 armor and half as much
  magic resist each, up to 8, 4 s, refreshed by his hits. The toggles "Stone Skin stacked" and "Full Grit" still start
  them full. Assumed: one stack a cast, however often it hits (the wiki doesn't say for his R's ticks). Simplified:
  Wukong's stacks all go after 5 s without a hit, not one a second; his regeneration (up to 2.1% in 5 s) isn't counted.
- **Graves' E** comes back 0.5 s sooner for each bullet that hits (`CUTS`): 2 s an attack up close, 3 s on a crit. It also
  resets his attack timer. For his shells, see the next section.
- **Recast windows** (`until`, `from` in `RECASTS`): Lee's Q2 is dropped later than 3 s after Q1; Naafiri's Q2 comes 0.5 to 4 s after.
- **Naafiri's recast isn't held until she is hurt**, on purpose: each side plays the best of its opening orders, judged by the
  health left at the end, so an order that wastes the heal at full health already loses to one that recasts later in the
  window. After the opening she is hurt anyway.

## Graves' reload, attacks between casts (2026-12-31)

- **`SHELLS`**: after Graves' second shot the next attack waits for the reload if that is longer than his attack timer. Wiki:
  2.08 s from empty at level 1, at best 0.651 reloads a second at level 1 and 0.891 at 18, both at 150% bonus attack speed
  from items and runes. Even steps between those points are assumed ("Precise formula is unknown"). E puts a shell
  back: mid-reload that is one shot, then a full reload. Without attack speed items the reload is about as long as his attack
  timer, so little changes; with Guinsoo's and Berserker's he ends fights with less health (margin 52 to 47 points).
  The gap between his two shots has no number anywhere found (game file, wiki, search); it stays his normal attack timer, which
  the wiki says "behaves normally". To be measured in the practice tool. Above 150% the reload gets slower again: not counted.
- **Crowd control that overlaps** runs side by side: the longest one counts, they don't add up. That rule stays. What was wrong
  was the order: attacks kept their places in the combo, so E then Q always overlapped. `bestOrders` now also tries the next
  attack between two casts in a row (`weaves`), after picking the cast order, and keeps it only if it helps.
  Trying every place for every attack would cost many times more fights; this costs about 6% more time.
  Zac's "Slingshot from afar" now helps him (41.5% of fights vs 39.7% off; before 38.1 vs 38.6; six opponents, 9 levels).

## Aatrox heals, Rek'Sai goes under again (2026-12-31)

Aatrox, from his texts and the wiki:
- **World Ender stunned the enemy for 2.5 s**: its text fears "nearby minions" only. The reader of crowd control now skips a
  word followed by minions or monsters. Sejuani's W ("Knocking Back minions and jungle monsters") had the same mistake.
- **He didn't heal at all.** Now: E's passive heals 16% + 1.3% per 100 bonus health of his damage, Deathbringer Stance heals
  all it deals, World Ender gives 20-40% attack damage and 50-100% stronger healing for its 10 s, from the cast.
- **Deathbringer Stance** comes back after 22-10 s, 2 s sooner for each attack or ability that lands (4 s for a Q edge, with
  "Q edges hit"). It starts just used, like Umbra Blades; the new toggle "Stance ready" has it up. Assumed: the
  empowered attack doesn't shorten its own cooldown (the wiki doesn't say). W's second hit isn't counted.
- E resets his attack timer (wiki).
- Six common opponents, 9 levels: 49.7% to 87.3% of fights. Large, and mostly the healing. Nothing real confirms it.

Rek'Sai (**`REBURROWS`**): she may go under again once the target can be knocked up again (10-6 s). 1 s without attacks (Un-burrow
can be cast 1 s after Burrow, wiki), Prey Seeker on the way if ready (10 s, wiki), Fury draining into health at the text's rate (a third
in that second), then Un-burrow's damage and 1 s knock-up. `bestOrders` adds it only when it leaves her better off. 39.9% to
51.1% of fights. Not counted: 0.15 s without attacks after surfacing.

## Healing the fights left out (2026-12-31)

Every jungler's texts were checked for healing that never showed in a fight. Fixed, all from the texts and the wiki:

| Jungler | What was missing | Fights won, before to after |
|---|---|---|
| Fiddlesticks | W heals 25-55% of its damage before resists; 60% of the cooldown left comes back after a full channel; its missing-health damage comes with the last tick | 48.1% to 75.2% |
| Ambessa | R's passive: abilities heal 15-20% of their damage, 10-30% armor penetration | 23.3% to 51.0% |
| Elise | Spider Form attacks: 14-44 magic damage and 6-12 healing by R's rank | 28.6% to 53.3% |
| Udyr | W: two attacks with 15-20% life steal, healing 1.2% max health each (was once a cast) | 48.1% to 67.1% |
| Lee Sin | W's recast: 10-26% omnivamp for 4 s; W's and E's recasts count for Flurry; his combos now recast W | 75.7% to 85.7% |

(Six common opponents: Vi, Viego, Jarvan IV, Wukong, Lillia, Diana; levels 3, 6, 9, 13, 18. It shows the size of the change, not whether it is right.)

- **Stuns end Fiddlesticks' W** (`breaks` in HELD): the rest of the channel is lost and it has its full cooldown. If the
  model had planned the next one sooner, it waits for the full cooldown and what was planned in between comes first
  (`postpone` in duel.js). The other channels follow, see below.
- **Left out, on the side card**: Wukong's regeneration (at most 2.1% max health in 5 s), Kindred's W heal at 100 stacks
  (at most 47-81, scaled by missing health; how many stacks they arrive with isn't known).
- Right already, or not for a 1v1: Talon's Q and Cho'Gath's passive (on a kill), Kayn's E (needs terrain), Evelynn's
  Demon Shade (out of combat), Naafiri's second R (after a takedown), Sion after death.

## Stuns end channels (2026-12-31)

`breaks` in HELD, from each ability's wiki page. Silences count too. The cooldown starts with the channel, so it runs in full.

| Channel | When crowd control hits | Fights won, before to after |
|---|---|---|
| Karthus R | lost | 61.9% to 61.4% |
| Fiddlesticks R (and W, above) | lost; "Crowstorm from afar" channels it before the fight, so nothing can end it | 75.2% to 70.5% |
| Bel'Veth E | the strikes left are lost, her damage reduction and healing end | 37.1% to 35.2% |
| Nunu R | goes off at once, damage by the share of the 3 s he channeled; his shield now comes as the channel starts, not at its end | 57.6% to 43.3% |

(Same six opponents and levels as above, with each side's combo as published. It shows the size of the change, not whether it is right.)

- Not ended: Briar's E and Pantheon's E (can't be interrupted), Warwick's R (his target is suppressed, so it can't stun him),
  Master Yi's W (played only as an attack reset, never held). Laners' channels (Katarina, Miss Fortune...) aren't in duels.
- Not modeled: after a broken channel everything planned next comes sooner by the time cut short, so an ability already on
  cooldown can come back that much early (at most 3 s, Karthus' and Nunu's R).
- **The order search** trades abilities' places in the published combo. An ultimate cast once no longer takes the places of an
  ability the combo repeats: Karthus was shown "R W R R Q R".

## Kill-only effects and skipped steps (2026-12-31)

- **Kill-only effects**: every jungler's text was searched for kills, takedowns and deaths, and the parts that count in a duel
  checked. None counts one now. Already off: Talon's Q heal, Cho'Gath's passive and R health, Bel'Veth's R (needs a takedown's
  coral), Naafiri's second R. Viego's possession heal is in his parts but nothing sets it off; the healing his fights show is Q's.
  Kindred's R ("no one dies") has its own queue item.
- **A combo step still on cooldown is skipped** and costs no time, unless the ability's text has a recast (Zed's W, Nunu's E,
  Skarner's Q): that press is real and takes its cast time. Before, each took 0.25 s (Lillia's, Kha'Zix's and Rengar's second Q).
  Fights won barely move (Rengar 32.9% to 31.9%, eleven others the same): the next attack was waiting for attack speed anyway.

## One Full Ferocity toggle, one Shock Blast per gate (2026-12-31)

- **Rengar's Full Ferocity** is now the 6 s version alone (it was "Ferocity, Q ready"); the 2 s version is dropped. The wiki has
  the missing rule: Ferocity can't run out for 10 s after dealing or taking damage, so coming from a camp with full stacks and Q
  back is what a player would do, while starting with Q, W and E all on cooldown is a fight he'd wait out. Fights won against the six
  opponents above: 31.9% without, 15.2% with the 2 s version, 31.9% with this one (W and E being on cooldown costs him as much
  as the empowered Q gives). An address with `a:ready` now opens without the toggle.
- **Jayce's gate** has a 16 s cooldown at every rank (game files and wiki; "16-10 s" above was wrong) and stands 4 s, against 8 s
  for Shock Blast: at most every other one is gated (`gate` in a condition and the engine, ability haste counted). The first
  cannon Q of a fight finds the gate ready. Fights won with the toggle: 35.7% to 32.9% (27.1% without it).

## Kayn's forms and ultimate (2026-12-31)

- **His forms count from level 9** (`from` in a condition). An estimate, not a measurement: the wiki has how orbs fill the bar
  (500 points, worth more each minute until 13:00) but no usual time; the one figure found is a Mobafire guide writer's "around
  11 minutes" (9 to 15), and a jungler is level 9 at about 10.8 minutes (`LEVEL_MINUTE`). Below 9 the toggles change nothing.
  Proposed: measure it, since Riot's match timelines have an event for the transformation.
- **R lands as he comes out**, 1.35 s after the cast (`HELD`, `HIDES`; wiki: 0.25 s in, 0.5 s before he can come out, 0.1 s to
  recast, 0.5 s until the damage). Nothing hits him inside. He comes out as soon as he can: staying the full time (2 s of channel)
  would only wait for cooldowns, and the model stops the other side's cooldowns while it can't act, which would favour him.
  The Shadow Assassin's bonus window starts as he comes out. Not modeled: R's cooldown starting after it (80-120 s, no matter here).
- Fights won against the six opponents above: blue Kayn 64.8% to 69.5%, Darkin Slayer 93.3% to 90.0%, Shadow Assassin 84.3% to
  86.2% (levels 3 and 6 now play blue Kayn). It shows the size of the change, not whether it is right.

## Cast times (2026-12-05)

Each cast took 0.25 s. The champion .bin files have `spellCastTime` (and sometimes `mCastTime`), but they don't
match the wiki's cast times, which match the game: Hecarim W 0.44 s in the files, none on the wiki; Viego E 0 vs
0.5; Lee Sin Q2 0.25 vs none; Hecarim R `mCastTime` 0.01 with `spellCastTime` 0.75. No rule over these fields gave the
wiki's answers, so the files aren't read. `CAST_TIMES` in labels.js lists the wiki's times where they differ from
0.25, and Qr (W, E and Rr likewise) for an ability's recasts; a recast not listed takes the first cast's time.
- Lee Sin: Q, E, R 0.25; Q2, W, W2, E2 none. Hecarim: all none. Talon: Q 100% of his windup (0.198 s at base attack
  speed, used as 0.2), W 0.25, E and R none. Viego: Q and W none, E 0.5, R 140% of his windup (0.35 s at base).
- Windup-based times are fixed at base attack speed (named assumption; they shorten with attack speed).
- Effect: Lee Sin's best level-6 order against Xin Zhao went from Q R E Q to Q E R Q (W2 and E2 now free).
- Added 2026-12-05 (wiki infoboxes): Graves Q, W, R 0.25, E none. Kha'Zix Q, W 0.25, E and R none (evolving's 2 s
  happens outside fights). Jarvan IV Q 0.4, W, E, R none (R's 0.35 s dash is travel, not cast). Qiyana Q and R 0.25,
  W and E none; Elemental Wrath has no field, so it takes Q's 0.25. Xin Zhao Q none, W 0.5 (four slashes in the first
  0.15 s, the thrust at the end; all counted at the cast), E none, R 0.35. Kayn Q none (0.25 s lockout not counted),
  W 0.55 in base form and as Darkin Slayer, none as Shadow Assassin (the condition's own `castTimes`, 2026-12-05), E and R none.
- Effect: with Xin Zhao's W 0.5 and R 0.35, Lee Sin's best level-6 order against him is Q R E Q again.
- Added 2026-12-05 (wiki infoboxes): Ekko Q, W 0.25, E none, R 0.5 (stasis from the start; the E attack is an attack).
  Nocturne Q 0.25, W, E, R (and the R dash) none. Wukong all none (Q's 0.2 windup belongs to the empowered attack).
  Briar Q, W (and Snack Attack) none; E and R only seen in a cut-off summary ("None • 0.15", "1 • 1.25"), left at
  0.25 until read in full. Rengar W, E, R none; Q 0.25 and empowered Q none, but one key covers both, so Q stays 0.25
  (named assumption). Elise: human Q 0.25, W 0.125, E 0.25, R none, spider abilities none; not listed until her forms'
  keys in the combo are mapped.
- Added 2026-12-05: Elise human Q 0.25, W 0.125, E 0.25; spider Q (Q2 in the combo) and R none; her spider W and E
  aren't cast in duels. Briar E "None • 0.15": charging starts at once, the release takes 0.15 s; the charge (up to 1 s,
  35% damage reduction and heals every 0.25 s, damage growing) isn't modeled, so E counts as an uncharged release. Briar R
  "1 • 1.25": the kick's 1 s, then 1.25 s once the hemolith hits before she dashes; listed as 2.25 s (named reading),
  flight and dash not counted (no seconds on the wiki).
- Next: Diana, Vi, Warwick, Nidalee, Kindred and the rest; Briar E's charge.
