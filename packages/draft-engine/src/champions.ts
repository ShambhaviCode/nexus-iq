/**
 * League of Legends champion catalog. Champion identity is the `id` slug; display names are for UI only.
 * `roles` lists positions a champion is commonly played in professional/high-elo play; it is guidance
 * for filtering and role suggestions, never a rule — any champion may be assigned any role.
 */
export const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"] as const;
export type Role = (typeof ROLES)[number];

export interface Champion {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly Role[];
}

const R: Record<string, Role> = { T: "TOP", J: "JUNGLE", M: "MID", B: "BOTTOM", S: "SUPPORT" };

// [id, name, role letters]
const RAW: readonly (readonly [string, string, string])[] = [
  ["aatrox", "Aatrox", "T"],
  ["ahri", "Ahri", "M"],
  ["akali", "Akali", "MT"],
  ["akshan", "Akshan", "MB"],
  ["alistar", "Alistar", "S"],
  ["ambessa", "Ambessa", "TJ"],
  ["amumu", "Amumu", "JS"],
  ["anivia", "Anivia", "M"],
  ["annie", "Annie", "MS"],
  ["aphelios", "Aphelios", "B"],
  ["ashe", "Ashe", "BS"],
  ["aurelionsol", "Aurelion Sol", "M"],
  ["aurora", "Aurora", "MT"],
  ["azir", "Azir", "M"],
  ["bard", "Bard", "S"],
  ["belveth", "Bel'Veth", "J"],
  ["blitzcrank", "Blitzcrank", "S"],
  ["brand", "Brand", "SJM"],
  ["braum", "Braum", "S"],
  ["briar", "Briar", "J"],
  ["caitlyn", "Caitlyn", "B"],
  ["camille", "Camille", "TS"],
  ["cassiopeia", "Cassiopeia", "MT"],
  ["chogath", "Cho'Gath", "TM"],
  ["corki", "Corki", "MB"],
  ["darius", "Darius", "T"],
  ["diana", "Diana", "JM"],
  ["drmundo", "Dr. Mundo", "TJ"],
  ["draven", "Draven", "B"],
  ["ekko", "Ekko", "JM"],
  ["elise", "Elise", "J"],
  ["evelynn", "Evelynn", "J"],
  ["ezreal", "Ezreal", "B"],
  ["fiddlesticks", "Fiddlesticks", "J"],
  ["fiora", "Fiora", "T"],
  ["fizz", "Fizz", "M"],
  ["galio", "Galio", "MS"],
  ["gangplank", "Gangplank", "T"],
  ["garen", "Garen", "T"],
  ["gnar", "Gnar", "T"],
  ["gragas", "Gragas", "JTS"],
  ["graves", "Graves", "J"],
  ["gwen", "Gwen", "TJ"],
  ["hecarim", "Hecarim", "J"],
  ["heimerdinger", "Heimerdinger", "MTS"],
  ["hwei", "Hwei", "MS"],
  ["illaoi", "Illaoi", "T"],
  ["irelia", "Irelia", "TM"],
  ["ivern", "Ivern", "J"],
  ["janna", "Janna", "S"],
  ["jarvaniv", "Jarvan IV", "J"],
  ["jax", "Jax", "TJ"],
  ["jayce", "Jayce", "TM"],
  ["jhin", "Jhin", "B"],
  ["jinx", "Jinx", "B"],
  ["ksante", "K'Sante", "T"],
  ["kaisa", "Kai'Sa", "B"],
  ["kalista", "Kalista", "B"],
  ["karma", "Karma", "SM"],
  ["karthus", "Karthus", "J"],
  ["kassadin", "Kassadin", "M"],
  ["katarina", "Katarina", "M"],
  ["kayle", "Kayle", "TM"],
  ["kayn", "Kayn", "J"],
  ["kennen", "Kennen", "T"],
  ["khazix", "Kha'Zix", "J"],
  ["kindred", "Kindred", "J"],
  ["kled", "Kled", "T"],
  ["kogmaw", "Kog'Maw", "B"],
  ["leblanc", "LeBlanc", "M"],
  ["leesin", "Lee Sin", "J"],
  ["leona", "Leona", "S"],
  ["lillia", "Lillia", "J"],
  ["lissandra", "Lissandra", "M"],
  ["lucian", "Lucian", "BM"],
  ["lulu", "Lulu", "S"],
  ["lux", "Lux", "SM"],
  ["malphite", "Malphite", "TS"],
  ["malzahar", "Malzahar", "M"],
  ["maokai", "Maokai", "SJT"],
  ["masteryi", "Master Yi", "J"],
  ["mel", "Mel", "MS"],
  ["milio", "Milio", "S"],
  ["missfortune", "Miss Fortune", "B"],
  ["mordekaiser", "Mordekaiser", "T"],
  ["morgana", "Morgana", "S"],
  ["naafiri", "Naafiri", "M"],
  ["nami", "Nami", "S"],
  ["nasus", "Nasus", "T"],
  ["nautilus", "Nautilus", "S"],
  ["neeko", "Neeko", "MS"],
  ["nidalee", "Nidalee", "J"],
  ["nilah", "Nilah", "B"],
  ["nocturne", "Nocturne", "J"],
  ["nunu", "Nunu & Willump", "J"],
  ["olaf", "Olaf", "TJ"],
  ["orianna", "Orianna", "M"],
  ["ornn", "Ornn", "T"],
  ["pantheon", "Pantheon", "SJT"],
  ["poppy", "Poppy", "JTS"],
  ["pyke", "Pyke", "S"],
  ["qiyana", "Qiyana", "MJ"],
  ["quinn", "Quinn", "T"],
  ["rakan", "Rakan", "S"],
  ["rammus", "Rammus", "J"],
  ["reksai", "Rek'Sai", "J"],
  ["rell", "Rell", "S"],
  ["renata", "Renata Glasc", "S"],
  ["renekton", "Renekton", "T"],
  ["rengar", "Rengar", "JT"],
  ["riven", "Riven", "T"],
  ["rumble", "Rumble", "TJ"],
  ["ryze", "Ryze", "MT"],
  ["samira", "Samira", "B"],
  ["sejuani", "Sejuani", "J"],
  ["senna", "Senna", "SB"],
  ["seraphine", "Seraphine", "SB"],
  ["sett", "Sett", "TS"],
  ["shaco", "Shaco", "JS"],
  ["shen", "Shen", "TS"],
  ["shyvana", "Shyvana", "J"],
  ["singed", "Singed", "T"],
  ["sion", "Sion", "T"],
  ["sivir", "Sivir", "B"],
  ["skarner", "Skarner", "JT"],
  ["smolder", "Smolder", "BM"],
  ["sona", "Sona", "S"],
  ["soraka", "Soraka", "S"],
  ["swain", "Swain", "SM"],
  ["sylas", "Sylas", "MJ"],
  ["syndra", "Syndra", "M"],
  ["tahmkench", "Tahm Kench", "TS"],
  ["taliyah", "Taliyah", "MJ"],
  ["talon", "Talon", "MJ"],
  ["taric", "Taric", "S"],
  ["teemo", "Teemo", "T"],
  ["thresh", "Thresh", "S"],
  ["tristana", "Tristana", "BM"],
  ["trundle", "Trundle", "JT"],
  ["tryndamere", "Tryndamere", "T"],
  ["twistedfate", "Twisted Fate", "M"],
  ["twitch", "Twitch", "B"],
  ["udyr", "Udyr", "J"],
  ["urgot", "Urgot", "T"],
  ["varus", "Varus", "B"],
  ["vayne", "Vayne", "BT"],
  ["veigar", "Veigar", "M"],
  ["velkoz", "Vel'Koz", "SM"],
  ["vex", "Vex", "M"],
  ["vi", "Vi", "J"],
  ["viego", "Viego", "J"],
  ["viktor", "Viktor", "M"],
  ["vladimir", "Vladimir", "MT"],
  ["volibear", "Volibear", "JT"],
  ["warwick", "Warwick", "JT"],
  ["wukong", "Wukong", "JT"],
  ["xayah", "Xayah", "B"],
  ["xerath", "Xerath", "MS"],
  ["xinzhao", "Xin Zhao", "J"],
  ["yasuo", "Yasuo", "MT"],
  ["yone", "Yone", "MT"],
  ["yorick", "Yorick", "T"],
  ["yunara", "Yunara", "B"],
  ["yuumi", "Yuumi", "S"],
  ["zac", "Zac", "J"],
  ["zed", "Zed", "M"],
  ["zeri", "Zeri", "B"],
  ["ziggs", "Ziggs", "BM"],
  ["zilean", "Zilean", "S"],
  ["zoe", "Zoe", "M"],
  ["zyra", "Zyra", "S"],
];

function toRoles(letters: string): Role[] {
  return [...letters].map((l) => {
    const role = R[l];
    if (!role) throw new Error(`Invalid role letter ${l}`);
    return role;
  });
}

export const CHAMPIONS: readonly Champion[] = Object.freeze(
  RAW.map(([id, name, roles]) => Object.freeze({ id, name, roles: Object.freeze(toRoles(roles)) })),
);

const BY_ID: ReadonlyMap<string, Champion> = new Map(CHAMPIONS.map((c) => [c.id, c]));

export function isKnownChampion(id: string): boolean {
  return BY_ID.has(id);
}

export function getChampion(id: string): Champion | undefined {
  return BY_ID.get(id);
}

export function championName(id: string): string {
  return BY_ID.get(id)?.name ?? id;
}

/** Normalises free text (display names, provider spellings) to a catalog id, e.g. "Kai'Sa" → "kaisa". */
export function championIdFromName(name: string): string | undefined {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (BY_ID.has(slug)) return slug;
  if (slug === "nunuwillump") return "nunu";
  if (slug === "renataglasc") return "renata";
  if (slug === "monkeyking") return "wukong";
  return undefined;
}

export function championsForRole(role: Role): Champion[] {
  return CHAMPIONS.filter((c) => c.roles.includes(role));
}
