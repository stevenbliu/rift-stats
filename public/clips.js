// Video clips on champion pages: embedded from YouTube, never copied, with the player loaded only when someone presses play (the poster image comes from YouTube too).
// To add or swap a video, edit CLEARS; an entry with its own creator takes a fifth item, a key of CREATORS.

const CREATORS = {
  bart1n: { name: "bart1n", url: "https://www.youtube.com/playlist?list=PLGh4smwhdKliRIUHuf-UHLEt9sljZ83PA" },
};

/**
 * Full clear guides: [how it starts, YouTube id, clear time in the video's title, month uploaded, creator (bart1n)].
 * From bart1n's "Season 16 Jungle Full Clear Guides", the newest per start (read 2026-12-31; all allow embedding).
 */
export const CLEARS = {
  Aatrox: [["blue", "BVsSn4wHvC4", "2:44", "2026-09"]],
  Ambessa: [["red", "reFNeL_jhG0", "2:48", "2026-11"], ["blue", "aYXYUzUj0eU", "2:39", "2026-06"]],
  Amumu: [["blue", "56ZFiOv_uZ0", "2:48", "2026-07"]],
  AurelionSol: [["red", "cqR-GoguEP0", "2:53", "2026-10"], ["blue", "Tz_3VHdODN8", "2:49", "2026-10"]],
  Brand: [["red", "onrf9dn5QxM", "2:40", "2026-11"]],
  Briar: [["red", "ovzXIsRAccU", "2:50", "2026-10"], ["blue", "FkN0lXW3yhM", "2:46", "2026-10"]],
  Chogath: [["red", "LBMIN8RNhc8", "2:44", "2026-09"], ["blue", "RO740JDaICk", "2:38", "2026-09"]],
  Corki: [["red", "LYK5Z61bgBY", "2:52", "2026-09"], ["blue", "kxS_EUo_uoU", "2:53", "2026-10"]],
  Darius: [["red", "ips3yv5lrIU", "2:35", "2026-07"], ["blue", "ISAOM81ksIQ", "2:30", "2026-06"]],
  Diana: [["red", "owCw4Yt4tsE", "2:41", "2026-10"], ["blue", "zJeJfDcJji8", "2:38", "2026-10"]],
  DrMundo: [["red", "njqCLuOFMfg", "2:38", "2026-10"], ["blue", "9LXdxFqS2As", "2:33", "2026-09"]],
  Ekko: [["recall", "uOQ0BxCZzpo", "2:49", "2026-07"]],
  Elise: [["blue", "sVMCcddkXc4", "2:37", "2026-06"]],
  Evelynn: [["red", "lV038QOfjEk", "2:42", "2026-11"], ["blue", "Es1TjyWHTsI", "2:37", "2026-11"]],
  Fiddlesticks: [["raptors", "o66unY39iZo", "2:22", "2026-05"]],
  Fizz: [["red", "s4mMoqo8aKI", "2:46", "2026-11"], ["blue", "GHkg6QlOlVc", "2:39", "2026-07"]],
  Garen: [["red", "6XXck-EWatc", "2:55", "2026-05"]],
  Gnar: [["blue", "Bl1HYXJzGbc", "2:43", "2026-05"]],
  Gragas: [["red", "OpVJdlDt4wQ", "2:52", "2026-11"], ["blue", "jUick_OPqtk", "2:45", "2026-11"]],
  Graves: [["red", "oBhuFFJHQ6c", "2:40", "2026-10"]],
  Gwen: [["red", "yK523y779Rk", "2:52", "2026-09"], ["blue", "fFe2_w7Y3Ss", "2:49", "2026-09"]],
  Hecarim: [["red", "olqPdElFB04", "2:44", "2026-07"], ["blue", "oaGyxmUYr10", "2:36", "2026-07"]],
  Ivern: [["red", "-iLJEu9IqWg", "2:22", "2026-06"], ["blue", "8jtD68clwnQ", "2:09", "2026-06"]],
  JarvanIV: [["blue", "QorE6mpoIqU", "2:37", "2026-05"]],
  Jax: [["blue", "6q9mvkMsUpk", "2:52", "2026-06"]],
  Jayce: [["red", "D1vKqARbsoc", "2:44", "2026-10"], ["blue", "mX0jOEOIehc", "2:47", "2026-10"]],
  Kaisa: [["blue", "FEkuQLaGB28", "2:48", "2026-07"]],
  Karthus: [["blue", "PHZvW1qK_EE", "2:28", "2026-07"]],
  Kayle: [["red", "4w3563aDUog", "2:53", "2026-09"], ["blue", "7ReNj5aD-XA", "2:52", "2026-09"]],
  Kayn: [["blue", "6PgoCIWhGEw", "2:35", "2026-06"], ["raptors", "hqETNocqwBo", "2:46", "2026-07"]],
  Khazix: [["red", "v2zyk1eq-Ag", "2:49", "2026-07"], ["blue", "j9z1AzsXwVs", "2:43", "2026-07"]],
  KogMaw: [["red", "q0Uar4tNV-k", "2:50", "2026-10"], ["blue", "m4liB24dwiE", "2:46", "2026-10"]],
  LeeSin: [["red", "JPNzD9iqSeY", "2:49", "2026-07"], ["blue", "4MXnzj6YkRk", "2:42", "2026-07"], ["recall", "PKVlMMMD5Hg", "2:52", "2026-07"]],
  Lillia: [["blue", "_NgFD_6HFMo", "2:42", "2026-06"], ["raptors", "3mO5YpryijE", "2:45", "2026-07"]],
  Locke: [["red", "QK2UZoykSno", "2:51", "2026-06"], ["blue", "CUuFjH7UrnM", "2:44", "2026-06"], ["recall", "7EOLuOyj6sw", "2:55", "2026-11"]],
  Malphite: [["red", "wKDILFoiaV0", "2:52", "2026-08"], ["blue", "bv5IA4C5nXo", "2:48", "2026-07"]],
  Maokai: [["red", "BAIKku794B8", "2:36", "2026-11"], ["blue", "e-R__WfZ6fs", "2:39", "2026-05"]],
  MasterYi: [["red", "ebQ3iIvj6zo", "2:49", "2026-09"], ["blue", "Jo4Hv7BrgU4", "2:46", "2026-09"]],
  MonkeyKing: [["red", "7PwdZ-_vnro", "2:49", "2026-06"], ["blue", "r38smTVRN3I", "2:43", "2026-06"]],
  Mordekaiser: [["red", "-bBr7-lNkzs", "2:41", "2026-07"], ["blue", "V53PmV8SubY", "2:38", "2026-06"]],
  Morgana: [["blue", "1ejInfOMVFs", "2:37", "2026-07"]],
  Naafiri: [["red", "VZPErJMZr8M", "2:46", "2026-10"], ["blue", "z8n6Y8PXd7Q", "2:48", "2026-10"]],
  Nasus: [["blue", "_39pYiA2vBA", "3:18", "2026-07"]],
  Nautilus: [["blue", "YeMP6UEL3sc", "2:39", "2026-06"]],
  Neeko: [["red", "At-ZQryXV1E", "2:42", "2026-09"], ["blue", "kLu1VEz2WJk", "2:37", "2026-09"]],
  Nidalee: [["blue", "VHaIXxi8JN4", "2:32", "2026-12"]],
  Nocturne: [["red", "-2OR7Zam3Qw", "2:43", "2026-10"], ["blue", "pSPta6SxaWQ", "2:39", "2026-07"]],
  Nunu: [["red", "ts0ixJ9mmbk", "2:43", "2026-11"], ["blue", "AE4l8iKPnOE", "2:41", "2026-06"]],
  Olaf: [["blue", "lgsg8KL2lt8", "2:29", "2026-05"]],
  Pantheon: [["blue", "otHDV5UOJNI", "2:46", "2026-07"]],
  Poppy: [["blue", "a46hdL7Iwvw", "2:50", "2026-06"]],
  Qiyana: [["red", "QBY-1Nlbfp8", "2:46", "2026-09"], ["blue", "ngvkShzA_gg", "2:38", "2026-09"], ["recall", "Y6K9B3RaLwE", "2:45", "2026-07"]],
  Quinn: [["blue", "vrqyuUPTjOc", "2:39", "2026-06"]],
  Rammus: [["blue", "VU0IrNewlqQ", "2:54", "2026-07"]],
  RekSai: [["red", "b0HZbn17e84", "2:47", "2026-06"], ["blue", "uh-pTDBDSfM", "2:46", "2026-10"]],
  Rengar: [["red", "5jQLh1bsR8A", "2:52", "2026-08"], ["blue", "oeouIu67x1U", "2:47", "2026-05"]],
  Sejuani: [["blue", "OEUiwS-Dyko", "2:37", "2026-06"]],
  Shaco: [["red", "y3hkQKZtivI", "2:28", "2026-07"], ["blue", "kJL2F-PqssU", "2:29", "2026-05"]],
  Shen: [["blue", "KK_hCvPjhSk", "2:39", "2026-10"]],
  Shyvana: [["red", "X6UuvgElVLo", "2:43", "2026-08"], ["blue", "Uu3qfE4RCDM", "2:34", "2026-08"]],
  Sion: [["red", "3xAeAh_qph4", "2:43", "2026-11"], ["blue", "wOY1e1KaA4U", "2:37", "2026-05"]],
  Swain: [["raptors", "1MR4eUfQcpA", "2:55", "2026-05"]],
  Sylas: [["red", "2Zl-_mNpE40", "2:56", "2026-11"], ["blue", "uvYku3_EcKQ", "2:54", "2026-07"]],
  Taliyah: [["blue", "j2yXprP-1U8", "2:39", "2026-07"]],
  Talon: [["raptors", "DCqspxjcHxw", "2:34", "2026-10"]],
  Teemo: [["red", "Kx17Y2LNkAQ", "2:50", "2026-10"], ["blue", "gGEWRlSm498", "2:55", "2026-10"]],
  Trundle: [["red", "NPiVGw9lcxE", "2:47", "2026-10"], ["blue", "7Gb0yWPFLAo", "2:40", "2026-05"]],
  TwistedFate: [["blue", "wepvefOuEkA", "2:52", "2026-12"]],
  Udyr: [["red", "SyIxg4eX7Ds", "2:41", "2026-10"], ["blue", "9CmC7Qne8gY", "2:38", "2026-05"]],
  Vayne: [["blue", "kHTzav_T4N4", "2:45", "2026-06"]],
  Vi: [["red", "xKOzHyK_INg", "2:51", "2026-10"], ["blue", "G0z6NJO3taQ", "2:48", "2026-06"]],
  Viego: [["red", "WqgaeEyksV8", "2:45", "2026-07"], ["blue", "pk_SdbstH1U", "2:38", "2026-06"]],
  Volibear: [["red", "CVVpCiRqz1M", "2:45", "2026-09"], ["blue", "Y9Fg4i1kFQ0", "2:45", "2026-09"]],
  Warwick: [["red", "P6VzNsvUwmY", "2:56", "2026-12"], ["blue", "_SF7BvRQ6rc", "2:50", "2026-12"]],
  XinZhao: [["red", "dOHOiXxnRiU", "2:55", "2026-09"], ["blue", "A5qjtLlHOOQ", "2:47", "2026-05"]],
  Yasuo: [["blue", "6YdUwYX3yrk", "2:43", "2026-06"]],
  Yone: [["blue", "PfURHkYNQxg", "2:52", "2026-12"]],
  Zaahen: [["blue", "ycksolBMrwE", "2:45", "2026-06"]],
  Zed: [["red", "iRDqShQVwds", "2:46", "2026-09"], ["blue", "qv0yBzme3u4", "2:36", "2026-09"]],
  Zyra: [["blue", "MqySKbCVRuo", "2:11", "2026-11"]],
};

const START = { red: "Red start", blue: "Blue start", raptors: "Raptor start", recall: "Raptors, then recall" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (ym) => `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

/** The one place that knows the video host. */
const video = {
  poster: (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  player: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
};

/** Fills el with a champion's clear videos, the start junglers use most first (usual: "red" or "blue"); hides it without any. */
export function showClears(el, id, name, usual) {
  const list = CLEARS[id];
  el.hidden = !list;
  if (!list) return;
  let at = Math.max(0, list.findIndex(([start]) => start === usual)), playing = false;
  const draw = () => {
    const [start, vid, time, when, by = "bart1n"] = list[at], c = CREATORS[by];
    el.innerHTML = `<div class="cardhead"><h2>Watch the clear</h2><div class="tabs" aria-label="Start">${list.map(([s, , t], i) => `<button data-clear="${i}" aria-pressed="${i === at}">${START[s]} <span class="muted">${t}</span></button>`).join("")}</div></div>
      <div class="clip">${playing
        ? `<iframe src="${video.player(vid)}" title="${name} ${START[start].toLowerCase()} full clear" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
        : `<button class="play" aria-label="Play ${name} ${START[start].toLowerCase()} full clear, ${time}"><img src="${video.poster(vid)}" alt="" loading="lazy"><i></i></button>`}</div>
      <p class="muted note">Guide by <a class="link" href="${c.url}" target="_blank" rel="noopener">${c.name}</a> on YouTube, ${month(when)}. Camps may have changed since.</p>`;
  };
  el.onclick = (e) => {
    const tab = e.target.closest("button[data-clear]");
    if (tab) { at = Number(tab.dataset.clear); draw(); el.querySelector(`button[data-clear="${at}"]`)?.focus(); } // keeps playing if it was
    else if (e.target.closest("button.play")) { playing = true; draw(); }
  };
  draw();
}
