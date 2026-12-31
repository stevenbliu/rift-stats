// Video clips on champion pages, played from their owners (YouTube creators, Riot), never copied, with the player loaded only when someone presses play (the poster image comes from YouTube too).
// To add or swap a video, edit CLEARS; an entry with its own creator takes a fifth item, a key of CREATORS.

import { abilityIcon, gameData, keyed } from "./abilities.js";
import { COMBOS } from "./combos.js";

const CREATORS = {
  bart1n: { name: "bart1n", url: "https://www.youtube.com/playlist?list=PLGh4smwhdKliRIUHuf-UHLEt9sljZ83PA" },
  bavbros: { name: "Bav Bros", url: "https://www.youtube.com/@BavBros98" },
  kingkonglol: { name: "KingKongLoL", url: "https://www.youtube.com/@kingkonglol" },
  chainedup: { name: "ChainedUp", url: "https://www.youtube.com/@ChainedUp.content" },
  // Its clips look like another site's combo clips under a new logo (not confirmed), so it isn't named as their maker.
  onlychallengers: { name: "Only Challengers", url: "https://www.youtube.com/@onlychallengers01", from: true },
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

/**
 * Combo guides: [YouTube id, year uploaded, creator (bavbros)], all allowing embedding, read 2026-12-31. The newest
 * per champion from Bav Bros' combo playlists, except Yuumi and Rell, reworked around or after theirs; then others for
 * the champions Bav Bros has none of.
 */
export const COMBO_VIDEOS = {
  Aatrox: ["88XkUqg93K0", 2023], Ahri: ["G8rTkHjhKiY", 2024], Akali: ["0ACFdnEYcP8", 2022], Akshan: ["kp1Mnvl-lfg", 2022],
  Alistar: ["fIL8E_PTDQo", 2024], Amumu: ["sTKsKJ7gUDE", 2021], Anivia: ["AaHY0Wba_oQ", 2021], Annie: ["dUKliuHZ_-g", 2022],
  AurelionSol: ["qka6uuSukPA", 2023], Aurora: ["ndv54AchVOQ", 2024], Azir: ["0sA_r93IfUs", 2021], Bard: ["pWzEEm-Dp9Q", 2023],
  Blitzcrank: ["UCtNO1lbXaI", 2021], Brand: ["umJu9jqd5oY", 2026], Braum: ["4YkBtzBoRLo", 2021], Briar: ["RkzAe_H5pT4", 2025],
  Caitlyn: ["ifBtc5jbFaI", 2020], Camille: ["nqNA0y4FGN8", 2026], Cassiopeia: ["K9Gs7tO4EQY", 2022], Chogath: ["Qiooz-D4eAo", 2021],
  Corki: ["YSVYcEuB3bo", 2023], Darius: ["hCHEOsIXYPA", 2023], Diana: ["ewxRmz7tKe4", 2024], Draven: ["RcnCCaXscCQ", 2022],
  Ekko: ["1dtJalee8Ok", 2020], Ezreal: ["8bTuewCXRBw", 2020], Fiddlesticks: ["9kNTHkkctUc", 2026], Fiora: ["-ElhhngEMhU", 2026],
  Fizz: ["hXB7jB-hK5o", 2020], Galio: ["BlsFaONLocA", 2021], Garen: ["mbiSuq3hRdg", 2025], Gnar: ["WjX2uP40Y7s", 2023],
  Gragas: ["guMz8DGNYDM", 2022], Graves: ["JnEBNPqyAAo", 2024], Gwen: ["7uhlqvPalWA", 2026], Irelia: ["PzZWul451gk", 2025],
  JarvanIV: ["AgPFydMLgo4", 2024], Jax: ["MA17c7zBnJ8", 2020], Jayce: ["Fe_syHnDZZg", 2024], Jhin: ["Nv6aufQjEiE", 2025],
  Jinx: ["L-Ruf9155x0", 2022], KSante: ["wblnii1LUwc", 2022], Kaisa: ["9glDpuiWnBc", 2024], Kassadin: ["YYOjE2axPc4", 2021],
  Katarina: ["LnyZ6WARuTY", 2020], Kayle: ["Sz7KdKrOCAE", 2021], Kayn: ["x3pkIFO2pgg", 2021], Kennen: ["fx-vFrgl5L4", 2021],
  Khazix: ["NcDYTbviuzM", 2022], KogMaw: ["FsTmy5TPAbM", 2021], Leblanc: ["ffJq191FeBw", 2022], LeeSin: ["UPNwT8gD7dU", 2026],
  Leona: ["RBuaq6bKmbc", 2021], Lillia: ["LgfgDFUIu_I", 2020], Lissandra: ["vtYXEap18EU", 2023], Lucian: ["69h0tylBVU0", 2023],
  Lulu: ["goJzmGD76ek", 2022], Lux: ["9JZ24mBLy-A", 2024], Malphite: ["GHXFCNtqtIE", 2025], Malzahar: ["O__GRdi34vY", 2023],
  Maokai: ["0bMGoaF6iqo", 2021], MasterYi: ["nTB1jhEm2f8", 2023], Mel: ["Sv-mI7AXI8U", 2025], MissFortune: ["ZzmnRcmaJ5U", 2024],
  MonkeyKing: ["l2w6OEtavhY", 2021], Mordekaiser: ["Qxqg96PiJ78", 2022], Morgana: ["aunLnR6c-j8", 2023], Naafiri: ["QtcjBlRSzyc", 2023],
  Nami: ["j6MyTP7-VBo", 2022], Nasus: ["W-9Yi6ugwrA", 2021], Nautilus: ["GEFBIrE0s9Q", 2022], Nilah: ["OiZWm5DLAu4", 2022],
  Nunu: ["Tih18We70gg", 2020], Orianna: ["mGp7XqDbWOA", 2026], Ornn: ["GR7FQ3Pa--o", 2020], Pantheon: ["mh5t0SKdYTU", 2025],
  Poppy: ["oDZ57TXmUB0", 2023], Pyke: ["AH_-weI-E-w", 2021], Qiyana: ["PrfXWIOKPqI", 2024], Quinn: ["0TlVZuIQnQk", 2022],
  Rakan: ["XldXq4XP4ww", 2023], RekSai: ["6kHkhs1wS0E", 2022], Renekton: ["-LJciVPtw_4", 2024], Rengar: ["4cTTbSwu_ZQ", 2026],
  Riven: ["caCNCUMpnNI", 2020], Rumble: ["QsScrMxn5ns", 2021], Ryze: ["6KfWYWpEKZI", 2026], Samira: ["Xr2qEUN99CQ", 2025],
  Sejuani: ["yBgW5WxrzbM", 2022], Senna: ["T6cKpXeqmNI", 2020], Seraphine: ["tCadH4CV674", 2022], Sett: ["FN4QC8x717M", 2020],
  Shaco: ["Q7t8ehepi-g", 2022], Shen: ["It3mlBcTZfc", 2022], Sion: ["Z9pIonv0uNc", 2022], Sivir: ["Gdan1LHZE38", 2022],
  Smolder: ["i0XXAk4q1Q8", 2024], Sona: ["7mFTc51lod8", 2022], Swain: ["7LZYckN1Hzw", 2023], Syndra: ["xFKELAxWVC0", 2022],
  Talon: ["A5N8Y7UgWrA", 2024], Taric: ["24yz29apn6g", 2023], Thresh: ["tDlpd0Cmnf0", 2025], Trundle: ["Z3MW1nm1Zms", 2025],
  TwistedFate: ["-Xm5BgOQKkE", 2021], Varus: ["V67MDfygiO0", 2023], Vayne: ["by46PL04FxA", 2026], Veigar: ["fNtTjOououo", 2020],
  Velkoz: ["Tx5Ke0AFOk8", 2021], Vex: ["zEMa-VCTUqE", 2021], Vi: ["rEt6TmIIs8s", 2022], Viego: ["y4zIzPWxIDk", 2023],
  Viktor: ["GrwhfjVI_js", 2024], Vladimir: ["oDf97TjBmGk", 2021], Volibear: ["rHRzL4yaVG0", 2025], Warwick: ["Cz1XZiQkVQw", 2022],
  Xayah: ["2JtboXLCvhA", 2024], Xerath: ["uj1u_Gu3drQ", 2021], Yasuo: ["BgnvbpeUPq0", 2023], Yone: ["_RNBH3XzUXo", 2021],
  Yorick: ["QLvZftnm16k", 2023], Zed: ["JqyNL28277k", 2024], Zeri: ["VAsO1k53qLs", 2022], Ziggs: ["YQ5ZNOz5RPI", 2023],
  Zoe: ["-5EXFxXfsM8", 2022], Zyra: ["queZYrMzfFM", 2022],
  Ambessa: ["1CjPa4_TvOY", 2025, "onlychallengers"], Aphelios: ["5pKagX-uEIA", 2025, "onlychallengers"], Belveth: ["o2p27CQ0b10", 2025, "onlychallengers"],
  DrMundo: ["QlwMK7GGf-M", 2025, "onlychallengers"], Elise: ["TVRQzzq_iZI", 2025, "onlychallengers"], Evelynn: ["zO-iUF9AbUU", 2025, "onlychallengers"],
  Gangplank: ["sqbLZfKOJV4", 2025, "onlychallengers"], Hecarim: ["cgDv5bP1sPc", 2025, "onlychallengers"], Heimerdinger: ["UNL3gPg9eXU", 2025, "onlychallengers"],
  Hwei: ["obge5zkfcM0", 2025, "onlychallengers"], Illaoi: ["Je-ms2vmC5o", 2025, "onlychallengers"], Ivern: ["yIU1qAh1c9g", 2025, "onlychallengers"],
  Janna: ["Z_ljURdmTPE", 2025, "onlychallengers"], Kalista: ["3zAxXP60kzg", 2025, "onlychallengers"], Karma: ["YNIUuzsufbo", 2025, "onlychallengers"],
  Karthus: ["Epbff5RGw-s", 2025, "onlychallengers"], Kled: ["r3NyYhcAYe8", 2025, "onlychallengers"], Milio: ["K8IJxun7iTQ", 2025, "onlychallengers"],
  Neeko: ["9eox-q09d6A", 2025, "onlychallengers"], Nidalee: ["gpCCXbCIStU", 2025, "onlychallengers"], Nocturne: ["zmGPryxaj-Y", 2025, "onlychallengers"],
  Olaf: ["1h-2PJDRuC0", 2025, "onlychallengers"], Rammus: ["kFauG5Jfnrk", 2026, "onlychallengers"], Rell: ["SK222Qx7OXQ", 2026, "chainedup"],
  Renata: ["Z7ln7kFlnz4", 2026, "onlychallengers"], Skarner: ["9L3E0a-2mvc", 2026, "onlychallengers"], Sylas: ["KD7r4pE3aAk", 2026, "onlychallengers"],
  Taliyah: ["IYaWtROv-kI", 2026, "onlychallengers"], Teemo: ["ofOK823o3QI", 2026, "onlychallengers"], Tristana: ["LhixqJQpXWc", 2026, "onlychallengers"],
  Tryndamere: ["4IBk2OD-7U0", 2025, "onlychallengers"], Twitch: ["R389I0GVvhs", 2026, "onlychallengers"], Udyr: ["7yrDiY5vf7o", 2026, "onlychallengers"],
  Urgot: ["9MueGBUa32o", 2026, "onlychallengers"], Yunara: ["PIR4Z7WSDmg", 2025, "onlychallengers"], Zaahen: ["1x-LnqMEyCU", 2025, "kingkonglol"],
  Zac: ["FIntMf8NNLc", 2025, "onlychallengers"],
};

const START = { red: "Red start", blue: "Blue start", raptors: "Raptor start", recall: "Raptors, then recall" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (ym) => `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

/** The one place that knows the video hosts. */
const video = {
  /** Riot's clip of one ability, from its champion pages. Not a documented address, so a missing clip is skipped. */
  ability: (key, slot, type) => {
    const k = String(key).padStart(4, "0");
    return `https://d28xe8vt774jo5.cloudfront.net/champion-abilities/${k}/ability_${k}_${slot}1.${type}`;
  },
  poster: (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  player: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
};

/** The poster with a play button, or the player once pressed. */
const youtube = (vid, playing, label) => `<div class="clip">${playing
  ? `<iframe src="${video.player(vid)}" title="${label}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
  : `<button class="play" aria-label="Play ${label}"><img src="${video.poster(vid)}" alt="" loading="lazy"><i></i></button>`}</div>`;
const credit = (by) => `${CREATORS[by].from ? "Video from" : "Guide by"} <a class="link" href="${CREATORS[by].url}" target="_blank" rel="noopener">${CREATORS[by].name}</a> on YouTube`;

/** Fills el with a champion's clear videos, the start junglers use most first (usual: "red" or "blue"); hides it without any. */
export function showClears(el, id, name, usual) {
  const list = CLEARS[id];
  el.hidden = !list;
  if (!list) return;
  let at = Math.max(0, list.findIndex(([start]) => start === usual)), playing = false;
  const draw = () => {
    const [start, vid, time, when, by = "bart1n"] = list[at];
    el.innerHTML = `<div class="cardhead"><h2>Watch the clear</h2><div class="tabs" aria-label="Start">${list.map(([s, , t], i) => `<button data-clear="${i}" aria-pressed="${i === at}">${START[s]} <span class="muted">${t}</span></button>`).join("")}</div></div>
      ${youtube(vid, playing, `${name} ${START[start].toLowerCase()} full clear, ${time}`)}
      <p class="muted note">${credit(by)}, ${month(when)}. Camps may have changed since.</p>`;
  };
  el.onclick = (e) => {
    const tab = e.target.closest("button[data-clear]");
    if (tab) { at = Number(tab.dataset.clear); draw(); el.querySelector(`button[data-clear="${at}"]`)?.focus(); } // keeps playing if it was
    else if (e.target.closest("button.play")) { playing = true; draw(); }
  };
  el.stop = () => { if (playing) { playing = false; draw(); } };
  draw();
}

/** Fills el with a champion's combo guide; hides it without one. */
export function showComboVideo(el, id, name) {
  const [vid, year, by = "bavbros"] = COMBO_VIDEOS[id] ?? [];
  el.hidden = !vid;
  if (!vid) return;
  const draw = (playing) => {
    el.innerHTML = `<h2>Combo guide</h2>${youtube(vid, playing, `${name} combo guide`)}
      <p class="muted note">${credit(by)}, ${year}.${year < 2025 ? " Abilities may have changed since." : ""}</p>`;
  };
  el.onclick = (e) => { if (e.target.closest("button.play")) draw(true); };
  el.stop = () => { if (el.querySelector("iframe")) draw(false); };
  draw(false);
}

/** Fills el with Riot's clip of each ability and, for junglers, their 1v1 combos played through step by step. */
export async function showAbilityClips(el, id, name, version) {
  const data = await gameData(`champions/${id}`), abilities = keyed(data);
  const own = COMBOS[id] ?? [];
  const lines = own[0] && own[0] === own[1] ? [["At every level", own[0].split(" ")]]
    : own.map((text, i) => [i ? "From level 6" : "Before level 6", text.split(" ")]);
  const each = lines.length; // the last line: single abilities, no combo
  lines.push(["Each ability", ["P", "Q", "W", "E", "R"]]);
  const plays = (k) => /^[PQWER]$/.test(k);
  let line = -1, at = -1;
  const chip = (k, l, i) => {
    if (!plays(k)) return `<span class="key aa">${k === "EAA" ? "AA+" : k}</span>`;
    const a = abilities.find((x) => x.key === k);
    return `<button data-step="${l},${i}" title="${(a?.name ?? k).replaceAll('"', "&quot;")}" aria-label="Play ${k}">${a ? abilityIcon(data, a, version) : ""}<b>${k}</b></button>`;
  };
  el.innerHTML = `<h2>Step by step</h2><div class="clip"><video muted playsinline controls hidden></video><p class="muted">Pick an ability${each ? ", or play a combo through" : ""}</p></div>
    ${lines.map(([label, keys], l) => `<div class="cseq"><span>${label}</span><div class="abar">${l === each ? "" : `<button class="go" data-step="${l},${keys.findIndex(plays)}" aria-label="Play the combo ${label.toLowerCase()}"><i></i></button>`}${keys.map((k, i) => chip(k, l, i)).join("")}</div></div>`).join("")}
    <p class="muted note">${each ? "1v1 openers, the ones InvadeOrNot starts from. AA is an attack, AA+ an empowered one. " : ""}Clips by Riot Games show one ability at a time, not the timing between them.</p>`;
  const v = el.querySelector("video"), hint = el.querySelector(".clip p");
  const play = (l, i) => {
    line = l; at = i;
    for (const b of el.querySelectorAll("button[data-step]:not(.go)")) b.setAttribute("aria-pressed", b.dataset.step === `${l},${i}`);
    hint.hidden = true;
    v.hidden = false;
    v.src = video.ability(data.key, lines[l][1][i], v.canPlayType("video/webm") ? "webm" : "mp4");
    v.play()?.catch(() => {}); // interrupted by the next pick
  };
  /** In a combo, on to the next ability not shown yet: a recast would only repeat its clip. Single abilities stop. */
  const next = () => {
    if (line === each) return false;
    const keys = lines[line][1];
    const i = keys.findIndex((k, n) => n > at && plays(k) && !keys.slice(0, n).includes(k));
    if (i < 0) return false;
    play(line, i);
    return true;
  };
  v.onended = next;
  v.onerror = () => {
    const k = lines[line]?.[1][at];
    if (!k || next()) return;
    v.hidden = true;
    hint.hidden = false;
    hint.textContent = `Riot has no clip of this ${k === "P" ? "passive" : "ability"}`;
  };
  el.onclick = (e) => {
    const b = e.target.closest("button[data-step]");
    if (b) play(...b.dataset.step.split(",").map(Number));
  };
  el.stop = () => v.pause();
}
