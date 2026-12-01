// Corrections to what engine.js reads from an ability's wording: by champion, slot and position among the parts it found.
// on: "cast", "attack" or "instead" (of the normal attack damage), times: how often by default, every: only every n-th attack.
export const LABELS = {
  Vayne: { W: { 0: { on: "attack", every: 3, times: 1 } } },
  Aatrox: { P: { 0: { times: 1 } } },
  Garen: { E: { 0: { times: 7 } } },
  Ahri: { R: { 0: { times: 1 } }, W: { 1: { times: 0 } } },
  Kaisa: { Q: { 0: { times: 6 } } },
  Katarina: { R: { 0: { times: 15 } } },
  Darius: { Q: { 1: { times: 0 } } },
  Jinx: { Q: { 0: { on: "instead", times: 0 } } },
  Gwen: { R: { 0: { times: 1 }, 1: { times: 0 }, 2: { times: 0 } } },
  Sona: { Q: { 1: { times: 0 }, 2: { times: 0 } } },
  Varus: { W: { 0: { on: "attack", times: 1 }, 1: { on: "cast", times: 3 }, 3: { times: 0 } } },
  KogMaw: { W: { 0: { on: "attack", times: 1 } } },
  MasterYi: { E: { 0: { on: "attack", times: 1 } } },
  TahmKench: { Q: { 2: { times: 0 } } },
  Viego: { R: { 1: { times: 0 } }, Q: { 1: { times: 0 } } },
};
