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

## What each side has at a level

All from what the site already collects, per champion, role and patch, for the chosen rank and player filter.

- **Level to minute:** when a jungler usually reaches each level (level 2 after the first camp, 3 after the second, about
  4 after a full clear). First from a fixed clear table; then measured from jungler timelines (participant frames have
  the level every minute), which the crawler already reads for clear times.
- **Gold at that minute:** the champion's gold per minute (`gpm` in the metrics), plus starting gold.
- **Items:** the jungle pet first (Scorchclaw, Mosstomper or Gustwalker, as the build has it), then walk the most common
  item order (`path`), with the first two items' component order (`cmp`) and boots
  timing, buying what the gold allows at that minute. Leftover gold buys the next component.
- **Skill points:** the most common skill taken at each level (`lv`).
- **Runes and shards:** the most common page and shards for the role.
- **Stacks:** none at first (Mejai's, Nasus Q, Veigar): a later option by minute.

## How a fight is played

- **One timeline, both sides:** a two-sided `duel()` in `public/engine.js`, reusing each side's parts, items and runes
  from `simulate()`. Each side's actions change the other's state: health, shields, healing, armor and magic resist
  changes, damage reduction, and crowd control that stops the other side from attacking or casting while it lasts.
- **Combos:** each jungler opens with a known combo, then keeps fighting: casts whatever is back, otherwise attacks.
  `public/combos.js` has one combo before level 6 and one from 6 for 43 junglers, picked from Mobalytics' combo pages
  (read 2026-12-03): duel lines only, no Flash, escapes or gank set-ups. Udyr, Taliyah and Zaahen have none published
  and fall back to "best ready ability first". Jayce, Nidalee and Elise use R (form swap) from level 1. Sylas's stolen
  ultimate is left out; Kindred and Ekko cast R when low. Later: try every order of the opening combo and keep the
  best, so both sides play well.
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
- Against real results: the crawler records matchup win rates, jungle included. Where the duel estimate and the real win rate
  disagree most, the model is missing something. Show both on the page.
- Practice tool: a few fights at fixed levels and items, recorded and turned into tests.

## Free tier

All computed in the browser from data the champion page already loads, plus the opponent's. Nothing new is stored,
apart from levels by minute if those are recorded from timelines (a small detail split, like `km`).
