# Done

One line per finished queue item, newest first.

- 2026-12-04: InvadeOrNot: Bel'Veth never casts R in a 1v1 (no Void Coral) and Sejuani's E waits for four frost stacks (`NEEDS`).
- 2026-12-04: InvadeOrNot Hecarim: W's armor, magic resist and 25% healing for 4 s, Q's stacks (shorter cooldown, more damage), in duels.
- 2026-12-04: InvadeOrNot Smite (40 true damage once it reaches champions) and pets: Scorchclaw burn, Mosstomper shield, Gustwalker does nothing in range.
- 2026-12-04: InvadeOrNot silences hold casts but not attacks, roots do nothing in range, shields end at their stated length (2.5 s otherwise).
- 2026-12-04: InvadeOrNot recasts: Aatrox Q, Evelynn Q, Wukong R deal their recast damage; Lee Sin Q2, Sylas E2, Nocturne R, Briar W, Ambessa Q2 land on the recast.
- 2026-12-03: InvadeOrNot builds: shopping at recalls through item recipes, full rune pages shown, rune stacks by minute.
- 2026-12-03: InvadeOrNot: two-sided `duel()`, junglers built at each level from their jungle rows, combos played, and the `#/invade` page for one pair (dark, light, phone checked).
- 2026-12-03: InvadeOrNot combos for 43 junglers from Mobalytics (`public/combos.js`).
- 2026-12-04: InvadeOrNot: Ignite in duels (true damage over 5 s, 40% healing cut, the role's usual spell pair); Flash changes nothing.
- 2026-12-04: InvadeOrNot combos for Udyr, Taliyah and Zaahen (from ability texts), Zaahen's Q recast; crowd control on monsters only no longer counts (Taliyah Q).
- 2026-12-04: InvadeOrNot: Udyr ranks R like Q, W and E (from level 1, up to 6), keeps it with "ultimates down", and his combo uses it.
- 2026-12-04: InvadeOrNot levels by minute: the crawler records jungle level-up times (`lm`), the duel page uses them from 20 games (fixed table otherwise, marked "~"); clock no longer prints "5:60".
- 2026-12-04: InvadeOrNot compares the model with real games: "Fights won" next to "Real games won" for the pair, and a check of A against its usual jungle opponents sorted by the gap.
- 2026-12-04: InvadeOrNot: usual-opponents check on live data for six junglers (`scripts/duel-gaps.mjs`); biggest gaps and their causes in docs/DUELS.md, each cause queued.
- 2026-12-04: InvadeOrNot: abilities with charges (Vi E: 2 charges, 14-8 s refresh) wait for a charge instead of a 1 s cooldown.
- 2026-12-04: InvadeOrNot: Kha'Zix Q deals its isolated damage (x2.1) in duels (`ISOLATED` in labels.js); the calculator keeps the plain damage.
- 2026-12-04: InvadeOrNot: Qiyana's W refreshes Q, W's on-hit magic damage on every attack, passive on the first hit and after each W (`RESETS`, `SET_UP` in labels.js).
- 2026-12-04: InvadeOrNot: form swappers fight in their other form after R (Nidalee as a cougar), R's free rank, Nidalee's Hunted mark (Takedown +30%, quick Pounce; `MARKS`, `RANKED_BY_R` in labels.js).
- 2026-12-04: InvadeOrNot: form swappers swap back mid-fight when the other form has an ability ready (Nidalee's heal and javelin, Jayce, Elise); engine casts with `form` and `swap`.
- 2026-12-04: InvadeOrNot: opening Nidalee javelin and Hecarim charge deal damage from halfway between minimum and maximum (`DISTANCE` in labels.js).
- 2026-12-04: InvadeOrNot: Lee Sin's high win share traced to his opponents' missing mechanics (now fixed); energy ruled out by replaying his casts (DUELS.md).
- 2026-12-04: InvadeOrNot: Qiyana's Q is Rock's in duels, its tremor counting below half health (`low` parts in the engine); Ice's root shown to hold nothing.
- 2026-12-04: InvadeOrNot: Qiyana's W attack speed is a passive while enchanted (was never applied in duels); she now wins 33-59% of fights against her usual opponents, up from 23-49%.
- 2026-12-04: InvadeOrNot: buffs on a timer in duels (attack speed for seconds or attacks, started by listed casts); Lee Sin's Flurry, 40% for two attacks after any cast.
- 2026-12-04: InvadeOrNot: why Qiyana trails Lee, Hecarim and Viego: the shop now buys the parts it can afford after one that doesn't fit (Qiyana spent 600 of 1,430 at level 6); the rest is her kit's range play, listed in DUELS.md.
- 2026-12-04: InvadeOrNot: cooldowns checked against the game files; single values are real, but charged abilities were lost: Rengar Q/W/E and Karthus Q now cast (Karthus won 0% of fights, now 14-31%), Vi E refresh from the files.
- 2026-12-04: InvadeOrNot: toggled auras tick every second from the start (`TOGGLES`): Karthus E deals its damage (he won 14-31% of fights, now 39-54%); Shyvana's dragon form marked not modeled.
- 2026-12-04: InvadeOrNot: Rengar's Ferocity (`EMPOWER`): every fourth Q/W/E is empowered, starting from 1 for the bush leap; Rengar gains 3-6 points of fights won vs Talon, Kha'Zix, Qiyana and Jarvan.
- 2026-12-04: InvadeOrNot: 15 buffs of 12 junglers now start when cast, for their text's seconds (Kindred, Wukong, Rek'Sai, Viego, Briar, Jarvan IV, Karthus, Master Yi, Nidalee, Rengar, Sion, Udyr); they counted for nothing in duels before.
- 2026-12-04: InvadeOrNot: Jayce's swaps and Hyper Charge: swapping back casts Mercury Hammer's damage, the cannon swap shreds, Hyper Charge is three capped-speed attacks, no hammer E in cannon form; Lee Sin vs Jayce 79% of fights to 66% (real 52%).
- 2026-12-04: InvadeOrNot: Naafiri's Packmates hit with each of her attacks (2-5 by level), R's takedown shield off, Q's recast grows with missing health (`count`, `grow` labels); Lee vs Naafiri 73% of fights to 69% (real 49%).
- 2026-12-04: InvadeOrNot: Jayce's hammer stance armor and magic resist, on from the start, off at each cannon swap, back at each hammer swap (`stance` guards); Jayce vs Qiyana 46% of fights to 56%, others within 5 points.
- 2026-12-04: InvadeOrNot: every order of each side's opening combo is tried (abilities trade places, up to 24) and the best against the other's written one kept; ↻ marks a reordered combo on the page.
- 2026-12-04: InvadeOrNot: each side card lists what the fight leaves out of that jungler's learned abilities (`GAPS` in labels.js, 16 junglers: Shyvana's dragon form, Sylas's stolen R, Rengar's W heal, ...).
- 2026-12-04: InvadeOrNot: Rengar's W heals 50% of the damage taken in the last 1.5 s (`RECOVERS`); crowd-control ranges read their low end and "Other nearby enemies" cc skipped (Viego W 0.25 s, no R knock-back); Kha'Zix vs Rengar 56% of fights to 47% (real 45%), Viego vs Hecarim 76% to 63% (real 44%).
- 2026-12-04: InvadeOrNot: Rengar's Q damage replaces his next attack instead of adding to it (empowered Q too, `boosted` charges in the engine); one hit per Q, Rengar loses more duels (level 6, no items: 3 of 6 wins to 0).
