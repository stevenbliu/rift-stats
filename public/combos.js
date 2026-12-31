// InvadeOrNot: the combo each jungler opens a 1v1 with, before and after level 6.
// Picked from Mobalytics' combo pages (mobalytics.gg/lol/champions/<name>/combos, read 2026-12-03), keeping duel
// lines and dropping Flash, escapes and gank set-ups. Keys: Q W E R, AA = basic attack, EAA = empowered attack
// (Shaco, Cho'Gath, Master Yi, Ekko, Zac, Shyvana passives). A key twice in a row is a recast (Lee Sin Q, Aatrox Q).
// After the combo a side keeps fighting: whatever is back, otherwise attacks. Udyr, Taliyah and Zaahen have no
// published combos: theirs are written from the ability texts (2026-12-04), see docs/DUELS.md.

/** Champion id → [before level 6, from level 6]. */
export const COMBOS = {
  // Written from the ability texts: Udyr stuns first (E's attacks), then each stance's two empowered attacks;
  // Taliyah knocks the target through her stones (E then W stuns), then Q; Zaahen dashes in, then Q's double slash,
  // W's pull and Q's recast (knock-up). Udyr's R is a stance ranked like the others: his second line plays whenever R has a point.
  Udyr: ["E AA AA Q AA AA W AA AA", "E AA AA R AA AA Q AA AA W AA AA"],
  Taliyah: ["E W Q AA", "E W Q AA"],
  Zaahen: ["E Q AA W Q AA", "E Q AA W Q AA R AA"],
  LeeSin: ["W AA AA W AA E AA E AA Q Q", "Q W R Q W AA E AA E AA"],
  JarvanIV: ["E Q AA W AA", "E Q AA R AA"],
  Graves: ["W AA E AA Q AA", "W Q AA E AA R AA"],
  Hecarim: ["E W AA Q AA", "E W AA Q AA R AA"],
  Viego: ["E Q AA W AA", "Q E AA W AA R AA"],
  Qiyana: ["E Q W AA Q", "E R AA Q W Q"],
  Khazix: ["E Q AA W", "R E Q AA W AA R AA Q"],
  Talon: ["W AA Q AA", "W Q AA AA R AA Q AA"],
  Jayce: ["AA Q R Q AA E", "AA Q R Q AA E"],
  Sylas: ["E E AA Q AA W AA AA", "E E AA Q AA W AA AA"],
  Rengar: ["AA Q E W AA AA Q AA", "R Q AA E W Q AA AA AA"],
  Naafiri: ["Q W Q E AA AA AA", "R Q AA E Q AA W AA AA AA"],
  MonkeyKing: ["E AA Q AA", "E W AA Q R AA Q R"],
  Nidalee: ["Q R W E Q", "Q R W E Q"],
  Vi: ["Q AA E AA E AA", "Q AA E AA R AA E AA"],
  Ekko: ["W E Q EAA AA AA", "W E Q EAA AA AA R"],
  Kindred: ["W AA Q AA E AA AA Q AA", "W Q E AA AA AA Q AA R"],
  Kayn: ["E Q AA W AA", "E AA Q AA W AA R Q AA"],
  Lillia: ["AA Q AA W AA E AA AA Q", "E R W Q"],
  Shaco: ["Q W EAA AA AA E", "Q W R EAA AA AA E"],
  Chogath: ["Q AA E W AA AA", "Q E EAA W AA R"],
  MasterYi: ["AA E AA AA Q EAA W AA", "R E Q AA AA AA EAA W AA"],
  Elise: ["E W Q AA R Q AA W AA", "E W Q AA R Q AA W AA"],
  XinZhao: ["E AA Q AA AA AA W AA", "E AA Q AA AA AA W AA R AA"],
  Diana: ["W AA AA Q E AA AA AA E AA", "Q E W AA R AA E AA"],
  Zyra: ["E W Q", "E W W Q R AA"],
  Nocturne: ["Q E AA AA AA", "Q E AA R AA R AA AA AA"],
  Evelynn: ["W E Q AA Q Q AA Q", "W Q Q E Q AA Q R"],
  Belveth: ["E W Q AA Q AA Q AA Q AA", "W R Q AA Q AA E AA"],
  RekSai: ["Q W AA Q AA AA E AA", "E Q W AA Q AA AA E AA R"],
  Zac: ["E Q EAA AA W AA", "E W Q EAA AA R W AA"],
  Briar: ["Q W W E AA AA", "R Q W W E"],
  Nunu: ["E E AA Q AA E AA W AA", "E AA Q E AA W R"],
  Shyvana: ["W AA E Q EAA AA", "R E W AA Q AA"],
  Karthus: ["Q W E AA Q Q AA", "Q W Q Q R Q"],
  Zed: ["W E Q W AA", "W E Q W R E AA"],
  Skarner: ["Q Q E AA W AA AA", "Q E AA Q AA R W AA AA"],
  Sion: ["E Q W AA AA W", "E Q W R AA AA W"],
  Ivern: ["W AA Q AA", "R Q E AA AA AA"],
  Sejuani: ["Q AA W AA E AA", "Q W AA AA E AA R AA"],
  Ambessa: ["Q AA E AA Q W", "E AA Q R AA Q AA"],
  Aatrox: ["W E Q AA Q AA Q", "R Q W E AA Q AA Q"],
  Fiddlesticks: ["E Q W", "R Q W E AA"],
};

/** Champions whose R is a form swap, ready from level 1: R appears before level 6. */
export const FORMS = new Set(["Jayce", "Nidalee", "Elise"]);

/** What the combos can't say yet, for the engine to handle later. */
export const COMBO_NOTES = {
  Sylas: "R steals the enemy's ultimate: left out",
  Kindred: "R keeps both alive: cast when low",
  Ekko: "R heals and rewinds: cast when low",
};

/** A combo as steps: { key: "Q"|"W"|"E"|"R"|"AA", empowered, recast }. */
export function comboSteps(text) {
  const keys = text.split(" ");
  return keys.map((k, i) => ({ key: k === "EAA" ? "AA" : k, empowered: k === "EAA", recast: k !== "AA" && k !== "EAA" && keys[i - 1] === k }));
}
