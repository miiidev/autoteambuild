import type { EnrichedTeamMember, SpreadFormat, StatEntry } from "../types/pokemon";
import { CATALOG } from "./dex";

export type StatKey = "hp" | "attack" | "defense" | "special-attack" | "special-defense" | "speed";

const STAT_ORDER: { key: StatKey; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "attack", label: "Atk" },
  { key: "defense", label: "Def" },
  { key: "special-attack", label: "SpA" },
  { key: "special-defense", label: "SpD" },
  { key: "speed", label: "Spe" },
];

const NATURE_MODS: Record<string, { up?: StatKey; down?: StatKey }> = {
  Lonely: { up: "attack", down: "defense" },
  Brave: { up: "attack", down: "speed" },
  Adamant: { up: "attack", down: "special-attack" },
  Naughty: { up: "attack", down: "special-defense" },
  Bold: { up: "defense", down: "attack" },
  Relaxed: { up: "defense", down: "speed" },
  Impish: { up: "defense", down: "special-attack" },
  Lax: { up: "defense", down: "special-defense" },
  Timid: { up: "speed", down: "attack" },
  Hasty: { up: "speed", down: "defense" },
  Jolly: { up: "speed", down: "special-attack" },
  Naive: { up: "speed", down: "special-defense" },
  Modest: { up: "special-attack", down: "attack" },
  Mild: { up: "special-attack", down: "defense" },
  Quiet: { up: "special-attack", down: "speed" },
  Rash: { up: "special-attack", down: "special-defense" },
  Calm: { up: "special-defense", down: "attack" },
  Gentle: { up: "special-defense", down: "defense" },
  Sassy: { up: "special-defense", down: "speed" },
  Careful: { up: "special-defense", down: "special-attack" },
};

/**
 * Parses an EV or Champions Stat Point string ("32 HP / 2 Def / 32 SpA" or "252 HP / 4 Def / 252 SpA")
 * into raw numeric values per stat.
 */
export function parseEVsToMap(evString?: string): Record<StatKey, number> {
  const evMap: Record<StatKey, number> = {
    hp: 0,
    attack: 0,
    defense: 0,
    "special-attack": 0,
    "special-defense": 0,
    speed: 0,
  };
  if (!evString) return evMap;

  for (const part of evString.split("/")) {
    const match = part.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) continue;
    const val = parseInt(match[1], 10);
    const label = match[2].toLowerCase().trim();
    if (label === "hp") evMap.hp = val;
    else if (label === "atk" || label === "attack") evMap.attack = val;
    else if (label === "def" || label === "defense") evMap.defense = val;
    else if (label === "spa" || label === "special-attack" || label === "spatk") evMap["special-attack"] = val;
    else if (label === "spd" || label === "special-defense" || label === "spdef") evMap["special-defense"] = val;
    else if (label === "spe" || label === "speed") evMap.speed = val;
  }
  return evMap;
}

/**
 * Heuristic check: in Champions, max per stat is 32 and max total is 66.
 * If all values <= 32 and total <= 68, it is in Champions Stat Points; otherwise Classic EVs.
 */
export function isChampionsPointSpread(evMap: Record<StatKey, number>): boolean {
  const vals = Object.values(evMap);
  const maxVal = Math.max(...vals);
  const sumVal = vals.reduce((a, b) => a + b, 0);
  if (sumVal === 0) return true;
  return maxVal <= 32 && sumVal <= 68;
}

/**
 * Returns Champions Stat Points (0..32 per stat) regardless of whether input is 32-scale or 252-scale.
 */
export function toChampionsPointsMap(evString?: string): Record<StatKey, number> {
  const raw = parseEVsToMap(evString);
  if (isChampionsPointSpread(raw)) return raw;
  const out = { ...raw };
  for (const k of Object.keys(out) as StatKey[]) {
    const ev = out[k];
    out[k] = ev <= 0 ? 0 : Math.min(32, Math.max(1, Math.floor((ev + 4) / 8)));
  }
  return out;
}

/**
 * Returns Showdown-legal Level-50 EVs (0..252 per stat, total <= 508) from either scale.
 * For Champions 32/32/2 (sum 66), trims the smallest non-zero stat from 12 EVs to 4 EVs -> 252/252/4 (sum 508).
 */
export function toShowdownEVsMap(evString?: string): Record<StatKey, number> {
  const raw = parseEVsToMap(evString);
  if (!isChampionsPointSpread(raw)) return raw;

  const out: Record<StatKey, number> = {
    hp: 0,
    attack: 0,
    defense: 0,
    "special-attack": 0,
    "special-defense": 0,
    speed: 0,
  };
  for (const k of Object.keys(raw) as StatKey[]) {
    const pts = raw[k];
    out[k] = pts <= 0 ? 0 : Math.min(252, pts * 8 - 4);
  }

  let total = Object.values(out).reduce((a, b) => a + b, 0);
  while (total > 508) {
    // Trim 8 EVs from the smallest positive EV stat (> 4) so Showdown legality (<= 510) holds
    let minKey: StatKey | null = null;
    let minVal = Infinity;
    for (const { key } of STAT_ORDER) {
      if (out[key] >= 12 && out[key] < minVal) {
        minVal = out[key];
        minKey = key;
      }
    }
    if (!minKey) break;
    out[minKey] -= 8;
    total -= 8;
  }
  return out;
}

export function formatSpreadString(evString: string | undefined, format: SpreadFormat): string {
  const map = format === "champions" ? toChampionsPointsMap(evString) : toShowdownEVsMap(evString);
  const parts: string[] = [];
  for (const { key, label } of STAT_ORDER) {
    if (map[key] > 0) parts.push(`${map[key]} ${label}`);
  }
  return parts.length > 0 ? parts.join(" / ") : format === "champions" ? "0 HP" : "4 HP";
}

export function getNatureMultiplier(nature: string | undefined, stat: StatKey): 1.1 | 0.9 | 1.0 {
  if (!nature || stat === "hp") return 1.0;
  const mod = NATURE_MODS[nature.trim()];
  if (!mod) return 1.0;
  if (mod.up === stat) return 1.1;
  if (mod.down === stat) return 0.9;
  return 1.0;
}

/**
 * Computes exact real Level-50 battle stats given Lv.50 0-investment stats,
 * Stat Points / EVs, and Nature.
 */
export function computeRealLv50Stats(
  stats: StatEntry[] | undefined,
  evString: string | undefined,
  nature: string | undefined
): Record<StatKey, number> {
  const pts = toChampionsPointsMap(evString);
  const result: Record<StatKey, number> = {
    hp: 150,
    attack: 100,
    defense: 100,
    "special-attack": 100,
    "special-defense": 100,
    speed: 100,
  };
  if (!stats) return result;

  for (const s of stats) {
    const baseLv50 = s.lv50_stat ?? (s.name === "hp" ? s.base_stat + 75 : s.base_stat + 20);
    const invested = s.name === "hp" && s.base_stat === 1 ? 1 : baseLv50 + (pts[s.name] || 0);
    const mult = getNatureMultiplier(nature, s.name);
    result[s.name] = Math.floor(invested * mult);
  }
  return result;
}

export function computeEffectiveSpeed(member: EnrichedTeamMember): {
  rawLv50: number;
  effective: number;
  itemNote: string | null;
} {
  const real = computeRealLv50Stats(member.stats, member.build?.evs, member.build?.nature);
  const rawLv50 = real.speed;
  const itemLow = (member.build?.item || "").toLowerCase();
  if (itemLow === "choice scarf") {
    return { rawLv50, effective: Math.floor(rawLv50 * 1.5), itemNote: "Scarf 1.5×" };
  }
  if (itemLow === "iron ball" || itemLow === "macho brace") {
    return { rawLv50, effective: Math.floor(rawLv50 * 0.5), itemNote: "0.5× Item" };
  }
  return { rawLv50, effective: rawLv50, itemNote: null };
}

/**
 * Formats a full 6-Pokémon team into Showdown / Pokepaste text, supporting both
 * Champions Stat Points (32/32/2) and Showdown-legal EVs (252/252/4).
 */
export function formatShowdownTeam(
  team: EnrichedTeamMember[],
  options: { spreadFormat: SpreadFormat; includeTera: boolean }
): string {
  return team
    .map((p) => {
      const b = p.build;
      const spreadLine = formatSpreadString(b?.evs, options.spreadFormat);
      const lines = [
        `${p.name}${b?.item ? ` @ ${b.item}` : ""}`,
        `Ability: ${b?.ability || "Unknown"}`,
        `Level: 50`,
      ];
      if (options.includeTera && b?.teraType) {
        lines.push(`Tera Type: ${b.teraType}`);
      }
      lines.push(`${options.spreadFormat === "champions" ? "Stat Points" : "EVs"}: ${spreadLine}`);
      lines.push(`${b?.nature || "Serious"} Nature`);
      for (const m of b?.moves || ["Protect"]) {
        lines.push(`- ${m}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

const SHOWDOWN_NAME_ALIASES: Record<string, string> = {
  basculegion: "Basculegion Male",
  "basculegion-m": "Basculegion Male",
  "basculegion-f": "Basculegion Female",
  "ninetales-alola": "Alolan Ninetales",
  "raichu-alola": "Alolan Raichu",
  "slowbro-galar": "Galarian Slowbro",
  "slowking-galar": "Galarian Slowking",
  "stunfisk-galar": "Galarian Stunfisk",
  "arcanine-hisui": "Hisuian Arcanine",
  "avalugg-hisui": "Hisuian Avalugg",
  "decidueye-hisui": "Hisuian Decidueye",
  "goodra-hisui": "Hisuian Goodra",
  "samurott-hisui": "Hisuian Samurott",
  "typhlosion-hisui": "Hisuian Typhlosion",
  "zoroark-hisui": "Hisuian Zoroark",
  "tauros-paldea-aqua": "Paldean Tauros Aqua Breed",
  "tauros-paldeaaqua": "Paldean Tauros Aqua Breed",
  "tauros-paldea-blaze": "Paldean Tauros Blaze Breed",
  "tauros-paldeablaze": "Paldean Tauros Blaze Breed",
  "tauros-paldea-combat": "Paldean Tauros Combat Breed",
  "tauros-paldeacombat": "Paldean Tauros Combat Breed",
  "rotom-wash": "Rotom Wash",
  "rotom-heat": "Rotom Heat",
  "rotom-mow": "Rotom Mow",
  "rotom-frost": "Rotom Frost",
  "rotom-fan": "Rotom Fan",
  palafin: "Palafin Zero Form",
  "lycanroc-dusk": "Lycanroc Dusk Form",
  "lycanroc-midnight": "Lycanroc Midnight Form",
};

/**
 * Parses a Showdown / Pokepaste text block or comma/newline-separated list of Pokémon
 * into canonical catalog Pokémon names.
 */
export function parseImportedPokemonNames(rawText: string): { matched: string[]; unmatched: string[] } {
  const blocks = rawText.trim().split(/\n\s*\n/);
  const candidates: string[] = [];

  if (blocks.length === 1 && !rawText.includes("Ability:") && !rawText.includes("@")) {
    // Simple newline or comma list
    for (const token of rawText.split(/[\n,]+/)) {
      const t = token.trim();
      if (t) candidates.push(t);
    }
  } else {
    for (const block of blocks) {
      const firstLine = block.split("\n")[0]?.trim();
      if (!firstLine) continue;
      const beforeAt = firstLine.split("@")[0].trim();
      // Strip gender "(M)" / "(F)" and extract species inside parentheses if nicknamed "Nick (Incineroar)"
      const withoutGender = beforeAt.replace(/\s*\([MF]\)\s*$/i, "").trim();
      const parenMatch = withoutGender.match(/\(([^)]+)\)\s*$/);
      const speciesRaw = (parenMatch ? parenMatch[1] : withoutGender).trim();
      if (speciesRaw) candidates.push(speciesRaw);
    }
  }

  const matched: string[] = [];
  const unmatched: string[] = [];

  for (const raw of candidates) {
    let key = raw.toLowerCase().trim();
    // Strip "-Mega", "-Mega-X", "-Mega-Y", "Mega "
    key = key.replace(/^mega\s+/, "").replace(/-mega(-[xy])?$/i, "");
    const mapped = SHOWDOWN_NAME_ALIASES[key] || key;
    const found = CATALOG.byName.get(mapped.toLowerCase());
    if (found) {
      if (!matched.includes(found.name)) matched.push(found.name);
    } else {
      unmatched.push(raw);
    }
  }

  return { matched, unmatched };
}
