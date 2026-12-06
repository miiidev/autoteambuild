import { Dex } from "@pkmn/dex";
import rawPokemonData from "../../backend/data/pokemon.json";
import type {
  CatalogPokemon,
  EnrichedTeamMember,
  RawFormEntry,
  RawPokemonRecord,
  UsageEntry,
} from "../types/pokemon";

export const ALL_TYPES = [
  "Normal", "Fire", "Water", "Electric", "Grass", "Ice",
  "Fighting", "Poison", "Ground", "Flying", "Psychic", "Bug",
  "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy",
] as const;

export type PType = (typeof ALL_TYPES)[number];

const CHART: Record<PType, { se?: PType[]; nv?: PType[]; ne?: PType[] }> = {
  Normal: { nv: ["Rock", "Steel"], ne: ["Ghost"] },
  Fire: { se: ["Grass", "Ice", "Bug", "Steel"], nv: ["Fire", "Water", "Rock", "Dragon"] },
  Water: { se: ["Fire", "Ground", "Rock"], nv: ["Water", "Grass", "Dragon"] },
  Electric: { se: ["Water", "Flying"], nv: ["Electric", "Grass", "Dragon"], ne: ["Ground"] },
  Grass: { se: ["Water", "Ground", "Rock"], nv: ["Fire", "Grass", "Poison", "Flying", "Bug", "Dragon", "Steel"] },
  Ice: { se: ["Grass", "Ground", "Flying", "Dragon"], nv: ["Fire", "Water", "Ice", "Steel"] },
  Fighting: { se: ["Normal", "Ice", "Rock", "Dark", "Steel"], nv: ["Poison", "Flying", "Psychic", "Bug", "Fairy"], ne: ["Ghost"] },
  Poison: { se: ["Grass", "Fairy"], nv: ["Poison", "Ground", "Rock", "Ghost"], ne: ["Steel"] },
  Ground: { se: ["Fire", "Electric", "Poison", "Rock", "Steel"], nv: ["Grass", "Bug"], ne: ["Flying"] },
  Flying: { se: ["Grass", "Fighting", "Bug"], nv: ["Electric", "Rock", "Steel"] },
  Psychic: { se: ["Fighting", "Poison"], nv: ["Psychic", "steel" as PType].map((s) => (s.charAt(0).toUpperCase() + s.slice(1)) as PType), ne: ["Dark"] },
  Bug: { se: ["Grass", "Psychic", "Dark"], nv: ["Fire", "Fighting", "Poison", "Flying", "Ghost", "Steel", "Fairy"] },
  Rock: { se: ["Fire", "Ice", "Flying", "Bug"], nv: ["Fighting", "Ground", "Steel"] },
  Ghost: { se: ["Psychic", "Ghost"], nv: ["Dark"], ne: ["Normal"] },
  Dragon: { se: ["Dragon"], nv: ["Steel"], ne: ["Fairy"] },
  Dark: { se: ["Psychic", "Ghost"], nv: ["Fighting", "Dark", "Fairy"] },
  Steel: { se: ["Ice", "Rock", "Fairy"], nv: ["Fire", "Water", "Electric", "Steel"] },
  Fairy: { se: ["Fighting", "Dragon", "Dark"], nv: ["Fire", "Poison", "Steel"] },
};

const IMMUNITY_ABILITIES: Record<string, PType> = {
  levitate: "Ground",
  "earth eater": "Ground",
  "flash fire": "Fire",
  "well-baked body": "Fire",
  "water absorb": "Water",
  "storm drain": "Water",
  "dry skin": "Water",
  "volt absorb": "Electric",
  "lightning rod": "Electric",
  "motor drive": "Electric",
  "sap sipper": "Grass",
};

const NON_MEGA_ITE = new Set(["eviolite", "white herb", "float stone", "light clay"]);
const PROTECT_MOVES = new Set([
  "protect", "detect", "spiky shield", "king's shield", "kings shield",
  "baneful bunker", "obstruct", "silk trap", "burning bulwark",
]);
const PIVOT_MOVES = new Set(["parting shot", "u-turn", "volt switch", "flip turn", "teleport", "chilly reception", "shed tail"]);

export function isMegaStone(itemName?: string | null): boolean {
  if (!itemName) return false;
  const clean = itemName.trim().toLowerCase();
  if (NON_MEGA_ITE.has(clean)) return false;
  if (clean.includes("charizardite") || clean.includes("mewtwonite") || clean.includes("raichunite")) return true;
  return clean.endsWith("ite") && clean.length >= 6;
}

export function parseUsagePct(val?: string | number | null): number {
  if (typeof val === "number") return val;
  if (!val) return 0;
  const m = String(val).match(/[-+]?\d*\.?\d+/);
  return m ? parseFloat(m[0]) : 0;
}

export function normalizeType(t: string): PType {
  const formatted = (t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()) as PType;
  return ALL_TYPES.includes(formatted) ? formatted : "Normal";
}

export function getDefensiveMultiplier(
  attackType: PType,
  defendTypes: string[],
  ability?: string | null
): number {
  if (ability) {
    const abClean = ability.toLowerCase().trim();
    if (IMMUNITY_ABILITIES[abClean] === attackType) return 0;
  }
  const c = CHART[attackType];
  let mult = 1;
  for (const rawDef of defendTypes) {
    const def = normalizeType(rawDef);
    if (c.ne?.includes(def)) return 0;
    if (c.se?.includes(def)) mult *= 2;
    else if (c.nv?.includes(def)) mult *= 0.5;
  }
  return mult;
}

export type MoveMetadata = {
  name: string;
  type: PType;
  category: "Physical" | "Special" | "Status";
  basePower: number;
  accuracy: number | true;
  shortDesc: string;
};

const moveMetaCache = new Map<string, MoveMetadata>();

export function getMoveMetadata(moveName: string): MoveMetadata {
  const key = moveName.toLowerCase().trim();
  const cached = moveMetaCache.get(key);
  if (cached) return cached;

  const dexMove = Dex.moves.get(moveName);
  const meta: MoveMetadata = dexMove.exists
    ? {
        name: dexMove.name,
        type: normalizeType(dexMove.type),
        category: dexMove.category as "Physical" | "Special" | "Status",
        basePower: dexMove.basePower || 0,
        accuracy: dexMove.accuracy,
        shortDesc: dexMove.shortDesc || dexMove.desc || "",
      }
    : {
        name: moveName.replace(/-/g, " "),
        type: "Normal",
        category: "Status",
        basePower: 0,
        accuracy: true,
        shortDesc: "",
      };

  moveMetaCache.set(key, meta);
  return meta;
}

export function getItemDescription(itemName?: string | null): string {
  if (!itemName) return "";
  const item = Dex.items.get(itemName);
  if (item.exists) return item.shortDesc || item.desc || "";
  if (isMegaStone(itemName)) return "Allows the holder to Mega Evolve in battle.";
  return "";
}

export function getAbilityDescription(abilityName?: string | null): string {
  if (!abilityName) return "";
  const ab = Dex.abilities.get(abilityName);
  return ab.exists ? ab.shortDesc || ab.desc || "" : "";
}

export function resolveMegaFormFromRaw(
  raw: RawPokemonRecord | undefined,
  itemName?: string | null
): RawFormEntry | null {
  if (!isMegaStone(itemName)) return null;
  const forms = raw?.availableForms || [];
  const megas = forms.filter((f) => String(f.formName || "").toLowerCase().startsWith("mega "));
  if (megas.length === 0) return null;
  const low = (itemName || "").trim().toLowerCase();
  if (low.endsWith(" x")) return megas.find((f) => (f.formName || "").toLowerCase().endsWith(" x")) || megas[0];
  if (low.endsWith(" y")) return megas.find((f) => (f.formName || "").toLowerCase().endsWith(" y")) || megas[0];
  return megas[0];
}

// Build pre-indexed catalog once at module load
function buildCatalog(): {
  list: CatalogPokemon[];
  byName: Map<string, CatalogPokemon>;
  pairScores: Map<string, number>;
} {
  const raws = rawPokemonData as unknown as RawPokemonRecord[];
  const centrality = new Map<string, number>();
  const pairScores = new Map<string, number>();

  for (const r of raws) {
    const aLow = String(r.name).toLowerCase();
    const tms = r.usageData?.teammates || [];
    tms.slice(0, 12).forEach((tm, idx) => {
      const bLow = String(tm.name || "").trim().toLowerCase();
      if (!bLow || bLow === aLow) return;
      centrality.set(bLow, (centrality.get(bLow) || 0) + Math.max(1, 12 - idx));
      const bonus = Math.max(1.5, 9 - 0.65 * idx);
      const k1 = aLow < bLow ? `${aLow}|${bLow}` : `${bLow}|${aLow}`;
      pairScores.set(k1, Math.min(14, (pairScores.get(k1) || 0) + bonus * 0.82));
    });
  }

  let maxCent = 1;
  for (const v of centrality.values()) {
    if (v > maxCent) maxCent = v;
  }

  const list: CatalogPokemon[] = raws.map((raw) => {
    const name = String(raw.name);
    const nameLow = name.toLowerCase();
    const usage = raw.usageData || {};
    const items = (usage.items || []).map((i) =>
      typeof i === "string" ? { name: i, usage: "0%" } : i
    );
    const abilitiesList = (usage.abilities || []).map((a) =>
      typeof a === "string" ? { name: a, usage: "0%" } : a
    );
    const movesList = (usage.moves || []).map((m) =>
      typeof m === "string" ? { name: m, usage: "15%" } : m
    );
    const topItem = items[0]?.name || "Sitrus Berry";
    const topItemPct = parseUsagePct(items[0]?.usage);
    const primaryMega = topItemPct >= 25 ? resolveMegaFormFromRaw(raw, topItem) : null;
    const megaRely = isMegaStone(topItem) && topItemPct >= 45;

    const rawTypes: string[] = raw.types || ["Normal"];
    const effectiveTypes: string[] =
      primaryMega && megaRely && primaryMega.types
        ? String(primaryMega.types)
            .split("/")
            .map((s) => s.trim())
            .filter(Boolean)
        : rawTypes;

    const bs = raw.baseStats || {};
    const lv50Stats = {
      hp: Number(bs.hp ?? 155),
      attack: Number(bs.attack ?? 100),
      defense: Number(bs.defense ?? 100),
      sp_attack: Number(bs.sp_attack ?? 100),
      sp_defense: Number(bs.sp_defense ?? 100),
      speed: Number(bs.speed ?? 100),
    };

    const effStats =
      primaryMega && megaRely && primaryMega.stats
        ? {
            hp: Number(primaryMega.stats.hp ?? lv50Stats.hp),
            attack: Number(primaryMega.stats.atk ?? lv50Stats.attack),
            defense: Number(primaryMega.stats.def ?? lv50Stats.defense),
            sp_attack: Number(primaryMega.stats.spa ?? lv50Stats.sp_attack),
            sp_defense: Number(primaryMega.stats.spd ?? lv50Stats.sp_defense),
            speed: Number(primaryMega.stats.spe ?? lv50Stats.speed),
          }
        : lv50Stats;

    const isShed = nameLow === "shedinja";
    const trueBaseStats = {
      hp: isShed ? 1 : Math.max(1, effStats.hp - 75),
      attack: Math.max(5, effStats.attack - 20),
      defense: Math.max(5, effStats.defense - 20),
      sp_attack: Math.max(5, effStats.sp_attack - 20),
      sp_defense: Math.max(5, effStats.sp_defense - 20),
      speed: Math.max(5, effStats.speed - 20),
    };

    const relevantMoves = new Map<string, number>();
    movesList.forEach((m, idx: number) => {
      const mName = String(m.name).toLowerCase().trim();
      const pct = parseUsagePct(m.usage ?? 15);
      if (pct >= 5 || idx < 6) relevantMoves.set(mName, pct);
    });

    const relevantAbilities = new Set<string>();
    abilitiesList.forEach((a, idx: number) => {
      const aName = String(a.name).toLowerCase().trim();
      const pct = parseUsagePct(a.usage ?? 20);
      if (pct >= 10 || idx === 0) relevantAbilities.add(aName);
    });
    if (primaryMega?.abilities) {
      primaryMega.abilities.forEach((ma: string) => relevantAbilities.add(ma.toLowerCase().trim()));
    }

    const roles: string[] = [];
    if (relevantAbilities.has("drizzle")) roles.push("Rain");
    if (relevantAbilities.has("drought") || relevantAbilities.has("orichalcum pulse")) roles.push("Sun");
    if (relevantAbilities.has("snow warning")) roles.push("Snow");
    if (relevantAbilities.has("sand stream")) roles.push("Sand");
    if ((relevantMoves.get("tailwind") || 0) >= 8) roles.push("Tailwind");
    if ((relevantMoves.get("trick room") || 0) >= 8) roles.push("Trick Room");
    if ((relevantMoves.get("fake out") || 0) >= 8) roles.push("Fake Out");
    if ((relevantMoves.get("follow me") || 0) >= 8 || (relevantMoves.get("rage powder") || 0) >= 8) roles.push("Redirect");
    if (relevantAbilities.has("intimidate")) roles.push("Intimidate");
    if ([...PIVOT_MOVES].some((pm) => (relevantMoves.get(pm) || 0) >= 8)) roles.push("Pivot");
    if ((relevantMoves.get("wide guard") || 0) >= 6) roles.push("Wide Guard");
    if ([...PROTECT_MOVES].some((pm) => (relevantMoves.get(pm) || 0) >= 10)) roles.push("Protect");

    const cent = centrality.get(nameLow) || 0;
    const ms = Math.log1p(cent) / Math.log1p(maxCent);
    const metaScore = Math.round(ms * 1000) / 10;
    const tier: "S" | "A" | "B" | "C" = ms >= 0.78 ? "S" : ms >= 0.58 ? "A" : ms >= 0.35 ? "B" : "C";

    const hasMega = (raw.availableForms || []).some((f) =>
      String(f.formName || "").toLowerCase().startsWith("mega ")
    );

    const topAbility =
      primaryMega && megaRely && primaryMega.abilities?.[0]
        ? primaryMega.abilities[0]
        : abilitiesList[0]?.name || "Standard";

    const bst =
      trueBaseStats.hp +
      trueBaseStats.attack +
      trueBaseStats.defense +
      trueBaseStats.sp_attack +
      trueBaseStats.sp_defense +
      trueBaseStats.speed;

    return {
      name,
      types: rawTypes,
      effectiveTypes,
      tier,
      metaScore,
      hasMega,
      megaRely,
      megaFormName: primaryMega?.formName || null,
      topItem,
      topAbility,
      roles,
      lv50Stats: effStats,
      trueBaseStats,
      bst,
      raw,
    };
  });

  const byName = new Map<string, CatalogPokemon>();
  for (const p of list) {
    byName.set(p.name.toLowerCase(), p);
  }

  return { list, byName, pairScores };
}

export const CATALOG = buildCatalog();

export function getCatalogEntry(name: string): CatalogPokemon | undefined {
  return CATALOG.byName.get(name.toLowerCase().trim());
}

export function buildMemberFromCatalog(
  name: string,
  overrideItem?: string
): EnrichedTeamMember | null {
  const entry = getCatalogEntry(name);
  if (!entry) return null;
  const usage = entry.raw.usageData || {};
  const item = overrideItem || entry.topItem || "Sitrus Berry";
  const megaForm = resolveMegaFormFromRaw(entry.raw, item);

  const activeTypes =
    megaForm?.types
      ? String(megaForm.types)
          .split("/")
          .map((s: string) => s.trim())
          .filter(Boolean)
      : entry.types;

  const baseBs = entry.raw.baseStats || {};
  const lv50 = megaForm?.stats
    ? {
        hp: Number(megaForm.stats.hp ?? baseBs.hp ?? 155),
        attack: Number(megaForm.stats.atk ?? baseBs.attack ?? 100),
        defense: Number(megaForm.stats.def ?? baseBs.defense ?? 100),
        "special-attack": Number(megaForm.stats.spa ?? baseBs.sp_attack ?? 100),
        "special-defense": Number(megaForm.stats.spd ?? baseBs.sp_defense ?? 100),
        speed: Number(megaForm.stats.spe ?? baseBs.speed ?? 100),
      }
    : {
        hp: Number(baseBs.hp ?? 155),
        attack: Number(baseBs.attack ?? 100),
        defense: Number(baseBs.defense ?? 100),
        "special-attack": Number(baseBs.sp_attack ?? 100),
        "special-defense": Number(baseBs.sp_defense ?? 100),
        speed: Number(baseBs.speed ?? 100),
      };

  const toUsageEntries = (arr?: (UsageEntry | string)[]): UsageEntry[] =>
    (arr || []).map((x) => (typeof x === "string" ? { name: x, usage: "" } : x));

  const moveEntries = toUsageEntries(usage.moves);
  const itemEntries = toUsageEntries(usage.items);
  const abilityEntries = toUsageEntries(usage.abilities);

  const isShed = entry.name.toLowerCase() === "shedinja";
  const movesRaw: string[] = moveEntries.map((m) => m.name);
  const moves = movesRaw.slice(0, 4);
  while (moves.length < 4) {
    for (const fb of ["Protect", "Helping Hand", "Tera Blast", "Facade"]) {
      if (!moves.includes(fb) && moves.length < 4) moves.push(fb);
    }
  }

  return {
    name: entry.name,
    activeForm: megaForm?.formName || entry.name,
    isMega: Boolean(megaForm),
    tier: entry.tier,
    metaScore: entry.metaScore,
    types: activeTypes,
    baseTypes: entry.types,
    roles: entry.roles,
    build: {
      ability: abilityEntries[0]?.name || "Standard",
      megaAbility: megaForm?.abilities?.[0] || null,
      item,
      nature: usage.natures?.[0]?.name || "Adamant",
      evs: usage.evs?.[0]?.name || "32 HP / 32 Atk / 2 Spe",
      teraType: usage.teraTypes?.[0]?.name || entry.types[0] || "Normal",
      moves,
    },
    options: {
      moves: moveEntries.slice(0, 12),
      items: itemEntries.slice(0, 8),
      abilities: abilityEntries.slice(0, 4),
      natures: (usage.natures || []).slice(0, 6),
      evs: (usage.evs || []).slice(0, 6),
      teraTypes: (usage.teraTypes || []).slice(0, 6),
    },
    buildName: "champions_ladder",
    isAutoGenerated: false,
    stats: [
      { name: "hp", lv50_stat: lv50.hp, base_stat: isShed ? 1 : Math.max(1, lv50.hp - 75) },
      { name: "attack", lv50_stat: lv50.attack, base_stat: Math.max(5, lv50.attack - 20) },
      { name: "defense", lv50_stat: lv50.defense, base_stat: Math.max(5, lv50.defense - 20) },
      { name: "special-attack", lv50_stat: lv50["special-attack"], base_stat: Math.max(5, lv50["special-attack"] - 20) },
      { name: "special-defense", lv50_stat: lv50["special-defense"], base_stat: Math.max(5, lv50["special-defense"] - 20) },
      { name: "speed", lv50_stat: lv50.speed, base_stat: Math.max(5, lv50.speed - 20) },
    ],
    baseBst: entry.bst,
  };
}

export const META_POOL_PRESETS: { id: string; label: string; desc: string; getNames: () => string[] }[] = [
  {
    id: "top30",
    label: "Top 30 Meta",
    desc: "Highest-usage Champions Doubles staples",
    getNames: () =>
      [...CATALOG.list]
        .sort((a, b) => b.metaScore - a.metaScore)
        .slice(0, 30)
        .map((p) => p.name),
  },
  {
    id: "rain",
    label: "Rain Matrix",
    desc: "Drizzle setters, Swift Swim & Rain pivots",
    getNames: () => {
      const core = CATALOG.list.filter(
        (p) =>
          p.roles.includes("Rain") ||
          p.effectiveTypes.includes("Water") ||
          ["Archaludon", "Whimsicott", "Incineroar", "Sinistcha", "Farigiraf", "Kingambit", "Raichu", "Sneasler"].includes(p.name)
      );
      return core
        .sort((a, b) => b.metaScore - a.metaScore)
        .slice(0, 26)
        .map((p) => p.name);
    },
  },
  {
    id: "sun",
    label: "Sun Offense",
    desc: "Drought setters, Chlorophyll & Fire/Grass cores",
    getNames: () => {
      const core = CATALOG.list.filter(
        (p) =>
          p.roles.includes("Sun") ||
          p.effectiveTypes.includes("Fire") ||
          p.effectiveTypes.includes("Grass") ||
          ["Whimsicott", "Garchomp", "Kingambit", "Farigiraf", "Sneasler", "Flutter Mane"].includes(p.name)
      );
      return core
        .sort((a, b) => b.metaScore - a.metaScore)
        .slice(0, 26)
        .map((p) => p.name);
    },
  },
  {
    id: "trickroom",
    label: "Trick Room",
    desc: "Setters, redirection & slow heavy breakers",
    getNames: () => {
      const core = CATALOG.list.filter(
        (p) =>
          p.roles.includes("Trick Room") ||
          p.roles.includes("Redirect") ||
          p.roles.includes("Fake Out") ||
          p.lv50Stats.speed <= 80
      );
      return core
        .sort((a, b) => b.metaScore - a.metaScore)
        .slice(0, 28)
        .map((p) => p.name);
    },
  },
];
