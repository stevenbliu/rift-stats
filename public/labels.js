// Corrections to what engine.js reads from an ability's wording: by champion, ability ("Q2" for a second form) and position
// among the parts it found.
// on: "cast", "attack" or "instead" (of the normal attack damage), times: how often by default.
// Which attacks: every (only every n-th), once (one attack per combo, for long cooldowns), after (so many attacks after a
// cast, saved up to max).
// follow: the count comes from the combo, until it's set by hand: attacks before it on the target (and abilities: { Q: 1 }), up to
// max, gone after "for" seconds without another or when used (unless keep), plus a fixed number. term: the stacks multiply only that
// piece of the sum, cycle: they start over after so many.
// casts: how many charges a cast gives instead of one ("after").
// In place of an attack: spell (counts as an ability: no critical strikes), critTimes and critMult (how often on a critical
// strike, and the share of the bonus critical damage it gets).
const off = { times: 0 };
const everyAttack = { on: "attack", times: 1 };
const once = { on: "attack", times: 1, once: 1 };
const nth = (every) => ({ on: "attack", times: 1, every });
const next = (after = 1, max = after) => ({ on: "attack", times: 1, after, max });

/**
 * Abilities held for a while, without attacking or casting meanwhile: "over" deals its damage evenly during that time, "before"
 * all of it after. Seconds, or the name of the number in the ability's text. For fights on a clock; a combo takes them at once.
 */
export const HELD = {
  Akshan: { R: { before: "channelduration" } },
  Belveth: { E: { over: "totalduration" } },
  Fiddlesticks: { W: { over: 2 }, R: { before: "channeltime" } },
  Garen: { E: { over: "duration" } },
  Katarina: { R: { over: "duration" } },
  Lucian: { R: { over: "duration" } },
  Malzahar: { R: { over: "ccduration" } },
  MissFortune: { R: { over: "basechannelduration" } },
  Nunu: { R: { before: "channelduration" } },
  Pantheon: { E: { over: "shieldduration" } },
  Samira: { R: { over: 2 } },
  Velkoz: { R: { over: 2.5 } },
  Warwick: { R: { over: "rduration" } },
};

export const LABELS = {
  Aatrox: { P: { 0: once } },
  Ahri: { R: { 0: { times: 1 } }, W: { 1: { times: 2 } } },
  Akali: { P: { 0: next() }, E: { 1: { times: 1 } } },
  Akshan: { P: { 0: everyAttack, 1: nth(3) } },
  Ambessa: { P: { 0: next(1, 3) } },
  Aphelios: { Q2: { 1: off, 2: off, 4: off }, E2: { 0: off, 1: off, 3: off }, R: { 1: off, 2: off, 3: off } },
  Ashe: { Q: { 0: { on: "instead", times: 0 } } },
  Azir: { P: { 0: off }, W: { 0: { on: "instead", spell: 1, times: 1 } } },
  Belveth: { E: { 0: { on: "cast", times: 6 }, 1: off }, R: { 2: off } },
  Blitzcrank: { R: { 0: { on: "attack", times: 0 } } },
  Corki: { P: { 0: everyAttack }, W: { 0: { times: 1 } } },
  Darius: { Q: { 1: off } },
  Diana: { R: { 1: off } },
  DrMundo: { E: { 1: off } },
  Ekko: { P: { 0: nth(3) } },
  Elise: { P: { 0: off, 1: off } },
  Evelynn: { Q: { 1: next(3), 2: { times: 3 } } },
  Fizz: { W: { 0: once } },
  Galio: { P: { 0: { on: "instead", times: 1, once: 1 } } },
  Gangplank: { P: { 0: once }, R: { 1: off } },
  Garen: { E: { 0: { times: 7 } } },
  Gnar: { W: { 0: nth(3) } },
  Graves: { P: { 0: { on: "instead", times: 1, critTimes: 1, critMult: 0.5 }, 1: { on: "instead", times: 3, critTimes: 5, critMult: 0.5 } } },
  Gwen: { Q: { 0: { follow: { plus: 1, max: 4, for: 6 } } }, R: { 0: { times: 1 }, 1: off, 2: off } },
  Heimerdinger: { R: { 0: off, 1: off, 4: off } },
  Hwei: { Q: { 1: off, 3: off, 4: off }, E: { 1: off, 2: off } },
  JarvanIV: { P: { 0: once } },
  Jhin: { P: { 0: nth(4) }, R: { 0: { times: 5 } } }, // three shots and one that counts twice
  Jinx: { Q: { 0: { on: "instead", times: 0 } } },
  Kaisa: { P: { 0: { ...everyAttack, follow: { term: 1, cycle: 5, for: 4 } }, 1: nth(5) }, Q: { 0: { times: 6 } } },
  Khazix: { W: { 2: off, 3: off }, E: { 1: off } }, // the evolved forms, with the same numbers
  Kalista: { E: { 1: { follow: { abilities: { Q: 1 }, plus: -1, for: 4 } } } }, // spears beyond the first
  Karma: { R: { 2: off, 3: off, 4: off } },
  Kassadin: { R: { 1: off } },
  Katarina: { R: { 0: { times: 15 }, 1: { times: 15 } } },
  Kayn: { Q: { 0: { times: 2 }, 2: off, 3: off }, W: { 1: off, 2: off }, R: { 3: off, 4: off } },
  Kindred: { P: { 0: off, 1: off } }, // part of W and E
  KogMaw: { W: { 0: everyAttack } },
  Leblanc: { R: { 1: { times: 1 }, 2: off, 4: off } },
  LeeSin: { R: { 1: off } },
  Lucian: { P: { 0: next(), 2: off }, R: { 0: off, 1: { times: 1 } } },
  Lulu: { P: { 0: everyAttack } },
  Lux: { P: { 0: next() } },
  MasterYi: { P: { 0: nth(4) }, E: { 0: everyAttack } },
  Mel: { P: { 0: off, 1: { ...next(), times: 3 } }, Q: { 0: off, 1: off, 2: { times: 1 } } },
  MissFortune: { P: { 0: once }, R: { 0: off } },
  Nautilus: { R: { 1: off } },
  Neeko: { Q: { 1: { times: 2 } } },
  Nunu: { Q: { 0: off, 1: off, 2: { times: 1 }, 3: { times: 1 } }, E: { 0: { times: 9 } }, R: { 1: { times: 1 } } },
  Pantheon: { Q: { 0: off } },
  Pyke: { Q: { 1: off } },
  RekSai: { Q: { 0: next(3) } },
  Renata: { P: { 0: once, 1: off }, Q: { 1: off } },
  Riven: { P: { 0: { ...next(1, 3), casts: { Q: 3 } } }, Q: { 0: { times: 2 } } },
  Samira: { Q: { 1: off } },
  Senna: { P: { 1: everyAttack } },
  Sett: { P: { 0: nth(2), 1: off }, Q: { 0: next(2) } },
  Shaco: { W: { 0: off }, R: { 1: off }, R2: { 1: off } },
  Shen: { Q: { 0: next(3), 1: next(3), 3: off } },
  Sion: { P: { 0: off } }, // only after dying
  Skarner: { Q: { 0: next(3), 1: { ...next(3), every: 3 }, 2: off } },
  Smolder: { Q: { 2: off } },
  Sona: { Q: { 1: off, 2: off } },
  Sylas: { P: { 0: { ...next(1, 3), on: "instead" }, 1: off } },
  Syndra: { W: { 1: off, 2: off }, E: { 1: off }, R: { 0: { times: 3 } } },
  TahmKench: { Q: { 2: off } },
  Talon: { P: { 0: once } },
  Taric: { P: { 0: next(2) } },
  Teemo: { E: { 1: once } },
  Thresh: { E: { 0: off, 1: { on: "attack", times: 0 } } },
  TwistedFate: { W: { 0: off, 1: off } }, // the gold card
  Twitch: { E: { 1: { follow: { max: 6, for: 6, keep: 1 } }, 2: { follow: { max: 6, for: 6, keep: 1 } } } },
  Udyr: { Q: { 1: next(2) }, R: { 0: { times: 4 }, 1: next(2) } },
  Urgot: { W: { 0: { on: "cast", times: 12 } } }, // 3 a second for 4 seconds
  Varus: { W: { 0: everyAttack, 1: { on: "cast", times: 3 }, 3: off } },
  Vayne: { W: { 0: nth(3) } },
  Viego: { R: { 1: off }, Q: { 1: off } },
  Volibear: { R: { 0: off, 1: off } },
  Warwick: { R: { 0: { on: "cast", times: 1 } } },
  Xerath: { R: { 0: { times: 4 }, 1: off } },
  XinZhao: { P: { 0: nth(3), 1: nth(3) }, Q: { 0: next(3) } },
  Yone: { Q: { 1: off } },
  Yunara: { Q: { 0: everyAttack, 1: { on: "attack", times: 0 } } },
  Yuumi: { Q: { 1: off } },
  Zaahen: { P: { 0: off } },
  Zoe: { W: { 0: { times: 3 } } },
};
