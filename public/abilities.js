// Ability data and texts, shared by the champion page and the calculator.

import { describe } from "./engine.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const loaded = new Map();
/** A file of public/data/, fetched once. */
export function gameData(name) {
  if (!loaded.has(name)) {
    loaded.set(name, fetch(`/data/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`No game data for ${name}`);
      return r.json();
    }).catch((e) => { loaded.delete(name); throw e; }));
  }
  return loaded.get(name);
}

/** Every ability with a key of its own: "Q", and "Q2" for its second form. */
export function keyed(champ) {
  const n = {};
  return champ.abilities.map((a) => {
    n[a.slot] = (n[a.slot] ?? 0) + 1;
    return { ...a, key: n[a.slot] === 1 ? a.slot : `${a.slot}${n[a.slot]}` };
  });
}

export function abilityIcon(champ, a, version, cls = "icon") {
  const own = a.icon ? a : champ.abilities.find((x) => x.slot === a.slot && x.icon);
  return own ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${version}/img/${own.slot === "P" ? "passive" : "spell"}/${esc(own.icon)}" alt="" loading="lazy" width="36" height="36">` : "";
}

// The game's own tooltip colors: damage by type, and each stat in the color it has everywhere in the game.
const KIND = {
  physicaldamage: "ad", scalead: "ad", scalelethality: "ad", armorpen: "ad", magicdamage: "ap", scaleap: "ap", truedamage: "true",
  healing: "hp", lifesteal: "hp", scalehealth: "hp", shield: "shield", scalearmor: "armor", scalemr: "mr", scalemana: "mana",
};
// Words that matter while playing, each with a look of its own: crowd control, keywords, speed, recasts.
const WORD = {
  status: "cc", keywordmajor: "key", keyword: "key", keywordstealth: "stealth", speed: "speed", attackspeed: "speed",
  spellname: "spell", recast: "recast", release: "recast", toggle: "recast", charge: "recast", onhit: "onhit",
};
const STAT_COLOR = { AD: "ad", lethality: "ad", AP: "ap", armor: "armor", "magic resist": "mr", health: "hp", mana: "mana" };
/** A formula with each "+50% AP" or "8% max health" part in its stat's color. */
const colored = (f) => esc(f).replace(/(?:\+|\b\d)[^()+[\]]*?\b(AD|AP|lethality|armor|magic resist|health|mana)\b/g, (m, stat) => `<span class="t-${STAT_COLOR[stat]}">${m}</span>`);

/** An ability's text as HTML. With x the numbers are worked out and the formula follows in muted text. */
export function abilityText(a, x, o = {}) {
  let inItem = false;
  const out = describe(a, x, o).map((p) => {
    if (p.br) {
      const close = inItem ? "</span>" : "";
      inItem = p.br === "li";
      return `${close}${inItem ? `<span class="li">` : "<br>"}`;
    }
    const kind = KIND[p.tag.toLowerCase()] ?? WORD[p.tag.toLowerCase()];
    const wrap = (t) => (kind ? `<span class="t-${kind}">${t}</span>` : /spellactive|spellpassive|passive|active|attention|evolve/i.test(p.tag) ? `<b>${t}</b>` : /rules/i.test(p.tag) ? `<span class="muted">${t}</span>` : t);
    if (p.text !== undefined) return wrap(esc(p.text));
    if (x) return wrap(`<b>${esc(p.number)}</b>${p.formula && !p.plain ? ` <small class="muted">[${colored(p.formula.replace(/^[+]/, ""))}]</small>` : ""}`);
    return wrap(`<b>${p.formula ? colored(p.formula.replace(/^[+]/, "")) : esc(p.number || "?")}</b>`);
  }).join("");
  return `<div class="atext">${out}${inItem ? "</span>" : ""}</div>`;
}

const list = (v) => v.map((n) => Number(n.toFixed(2))).join("/");
export const abilityFacts = (a) => [
  a.cd?.some(Boolean) ? `Cooldown ${list(a.cd)} s` : "",
  a.cost?.length ? `Cost ${list(a.cost)} ${esc(a.res && a.res !== "None" ? a.res.toLowerCase() : "")}` : "",
].filter(Boolean).join(" · ");
