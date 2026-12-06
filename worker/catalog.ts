import rawPokemonData from "../backend/data/pokemon.json";

export const ALL_TYPES = [
  "normal", "fire", "water", "electric", "grass", "ice",
  "fighting", "poison", "ground", "flying", "psychic", "bug",
  "rock", "ghost", "dragon", "dark", "steel", "fairy",
] as const;

const TYPE_TO_IDX: Record<string, number> = Object.fromEntries(
  ALL_TYPES.map((t, i) => [t, i])
);

export const ALL_ROLES = [
  "rain_setter",
  "sun_setter",
  "snow_setter",
  "sand_setter",
  "trick_room_setter",
  "tailwind_setter",
  "speed_control_spread",
  "fake_out",
  "redirector",
  "intimidate",
  "pivot",
  "wide_guard",
  "rain_abuser",
  "sun_abuser",
  "sand_abuser",
  "snow_abuser",
  "trick_room_abuser",
  "fast_sweeper",
  "protect_user",
] as const;

const ROLE_TO_IDX: Record<string, number> = Object.fromEntries(
  ALL_ROLES.map((r, i) => [r, i])
);

const CHART_RAW: Record<string, { se?: string[]; nv?: string[]; ne?: string[] }> = {
  normal: { nv: ["rock", "steel"], ne: ["ghost"] },
  fire: { se: ["grass", "ice", "bug", "steel"], nv: ["fire", "water", "rock", "dragon"] },
  water: { se: ["fire", "ground", "rock"], nv: ["water", "grass", "dragon"] },
  electric: { se: ["water", "flying"], nv: ["electric", "grass", "dragon"], ne: ["ground"] },
  grass: { se: ["water", "ground", "rock"], nv: ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"] },
  ice: { se: ["grass", "ground", "flying", "dragon"], nv: ["fire", "water", "ice", "steel"] },
  fighting: { se: ["normal", "ice", "rock", "dark", "steel"], nv: ["poison", "flying", "psychic", "bug", "fairy"], ne: ["ghost"] },
  poison: { se: ["grass", "fairy"], nv: ["poison", "ground", "rock", "ghost"], ne: ["steel"] },
  ground: { se: ["fire", "electric", "poison", "rock", "steel"], nv: ["grass", "bug"], ne: ["flying"] },
  flying: { se: ["grass", "fighting", "bug"], nv: ["electric", "rock", "steel"] },
  psychic: { se: ["fighting", "poison"], nv: ["psychic", "steel"], ne: ["dark"] },
  bug: { se: ["grass", "psychic", "dark"], nv: ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"] },
  rock: { se: ["fire", "ice", "flying", "bug"], nv: ["fighting", "ground", "steel"] },
  ghost: { se: ["psychic", "ghost"], nv: ["dark"], ne: ["normal"] },
  dragon: { se: ["dragon"], nv: ["steel"], ne: ["fairy"] },
  dark: { se: ["psychic", "ghost"], nv: ["fighting", "dark", "fairy"] },
  steel: { se: ["ice", "rock", "fairy"], nv: ["fire", "water", "electric", "steel"] },
  fairy: { se: ["fighting", "dragon", "dark"], nv: ["fire", "poison", "steel"] },
};

const TYPE_MATRIX = new Float32Array(18 * 18).fill(1.0);
for (const [atk, rel] of Object.entries(CHART_RAW)) {
  const ai = TYPE_TO_IDX[atk];
  for (const d of rel.se || []) TYPE_MATRIX[ai * 18 + TYPE_TO_IDX[d]] = 2.0;
  for (const d of rel.nv || []) TYPE_MATRIX[ai * 18 + TYPE_TO_IDX[d]] = 0.5;
  for (const d of rel.ne || []) TYPE_MATRIX[ai * 18 + TYPE_TO_IDX[d]] = 0.0;
}

const NON_MEGA_ITE = new Set(["eviolite", "white herb", "float stone", "light clay"]);
const INVALID_ITEMS = new Set(["", "unknown item", "nothing", "none", "no item"]);
const PROTECT_MOVES = new Set([
  "protect", "detect", "spiky shield", "king's shield", "kings shield",
  "baneful bunker", "obstruct", "silk trap", "burning bulwark",
]);
const PIVOT_MOVES = new Set(["parting shot", "u-turn", "volt switch", "flip turn", "teleport", "chilly reception", "shed tail"]);
const SPEED_SPREAD_MOVES = new Set(["icy wind", "electroweb", "bulldoze"]);
const REDIRECT_MOVES = new Set(["follow me", "rage powder"]);

const IMMUNITY_ABILITIES: Record<string, string> = {
  levitate: "ground",
  "earth eater": "ground",
  "flash fire": "fire",
  "well-baked body": "fire",
  "water absorb": "water",
  "storm drain": "water",
  "dry skin": "water",
  "volt absorb": "electric",
  "lightning rod": "electric",
  "motor drive": "electric",
  "sap sipper": "grass",
};

function isMegaStone(item?: string | null): boolean {
  if (!item) return false;
  const c = item.trim().toLowerCase();
  if (NON_MEGA_ITE.has(c)) return false;
  if (c.includes("charizardite") || c.includes("mewtwonite") || c.includes("raichunite")) return true;
  return c.endsWith("ite") && c.length >= 6;
}

function parsePct(val: unknown): number {
  if (typeof val === "number") return val;
  if (typeof val !== "string") return 0;
  const m = val.match(/[-+]?\d*\.?\d+/);
  return m ? parseFloat(m[0]) : 0;
}

interface RawForm {
  formName?: string;
  types?: string;
  abilities?: string[];
  stats?: { hp?: number; atk?: number; def?: number; spa?: number; spd?: number; spe?: number };
}

interface RawEntry {
  name: string;
  types?: string[];
  requires_item?: string;
  baseStats?: { hp?: number; attack?: number; defense?: number; sp_attack?: number; sp_defense?: number; speed?: number };
  availableForms?: RawForm[];
  usageData?: {
    moves?: ({ name: string; usage: string } | string)[];
    items?: ({ name: string; usage: string } | string)[];
    abilities?: ({ name: string; usage: string } | string)[];
    natures?: { name: string; usage: string }[];
    evs?: { name: string; usage: string }[];
    teraTypes?: { name: string; usage: string }[];
    teammates?: { name: string; usage: string }[];
  } | null;
}

function resolveMegaForm(raw: RawEntry, itemName?: string | null): RawForm | null {
  if (!isMegaStone(itemName)) return null;
  const megas = (raw.availableForms || []).filter((f) =>
    String(f.formName || "").toLowerCase().startsWith("mega ")
  );
  if (!megas.length) return null;
  const low = (itemName || "").trim().toLowerCase();
  if (low.endsWith(" x")) return megas.find((f) => (f.formName || "").toLowerCase().endsWith(" x")) || megas[0];
  if (low.endsWith(" y")) return megas.find((f) => (f.formName || "").toLowerCase().endsWith(" y")) || megas[0];
  return megas[0];
}

export interface IndexedPokemon {
  idx: number;
  name: string;
  nameLow: string;
  types: string[];
  effectiveTypes: string[];
  baseStats: { hp: number; attack: number; defense: number; sp_attack: number; sp_defense: number; speed: number };
  trueBaseStats: { hp: number; attack: number; defense: number; sp_attack: number; sp_defense: number; speed: number };
  raw: RawEntry;
  roles: Record<string, number>;
  megaRely: boolean;
  topItemPct: number;
  metaScore: number;
  tier: "S" | "A" | "B" | "C";
  isPhysical: boolean;
  isSpecial: boolean;
}

export class EdgePokemonCatalog {
  readonly entries: IndexedPokemon[] = [];
  readonly nameToIdx = new Map<string, number>();
  readonly numPokemon: number;
  readonly featDim = 18 + ALL_ROLES.length + 7; // 44

  readonly typeOnehot: Float32Array;
  readonly weakMatrix: Float32Array;
  readonly resistMatrix: Float32Array;
  readonly roleMatrix: Float32Array;
  readonly pairMatrix: Float32Array;
  readonly metaScores: Float32Array;
  readonly megaRelyVec: Float32Array;
  readonly physVec: Float32Array;
  readonly specVec: Float32Array;
  readonly featureSlices: Float32Array[];

  constructor() {
    const raws = rawPokemonData as unknown as RawEntry[];
    this.numPokemon = raws.length;
    const N = this.numPokemon;
    const R = ALL_ROLES.length;

    const relevantAbilitiesPerMon: Set<string>[] = [];
    const effStatsPerMon: { hp: number; attack: number; defense: number; sp_attack: number; sp_defense: number; speed: number }[] = [];

    raws.forEach((raw, idx) => {
      const name = raw.name;
      const nameLow = name.toLowerCase();
      const usage = raw.usageData || {};
      const itemsU = (usage.items || []).map((x) => (typeof x === "string" ? { name: x, usage: "0%" } : x));
      const topItem = itemsU[0]?.name || "Sitrus Berry";
      const topItemPct = parsePct(itemsU[0]?.usage);
      const primaryMega = topItemPct >= 25 ? resolveMegaForm(raw, topItem) : null;
      const megaRely = isMegaStone(topItem) && topItemPct >= 45;

      const rawTypes = raw.types || ["Normal"];
      const effTypes =
        primaryMega && megaRely && primaryMega.types
          ? primaryMega.types.split("/").map((s) => s.trim()).filter(Boolean)
          : [...rawTypes];

      const bs = raw.baseStats || {};
      const lv50 = {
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
              hp: Number(primaryMega.stats.hp ?? lv50.hp),
              attack: Number(primaryMega.stats.atk ?? lv50.attack),
              defense: Number(primaryMega.stats.def ?? lv50.defense),
              sp_attack: Number(primaryMega.stats.spa ?? lv50.sp_attack),
              sp_defense: Number(primaryMega.stats.spd ?? lv50.sp_defense),
              speed: Number(primaryMega.stats.spe ?? lv50.speed),
            }
          : lv50;

      const isShed = nameLow === "shedinja";
      const trueBaseStats = {
        hp: isShed ? 1 : Math.max(1, lv50.hp - 75),
        attack: Math.max(5, lv50.attack - 20),
        defense: Math.max(5, lv50.defense - 20),
        sp_attack: Math.max(5, lv50.sp_attack - 20),
        sp_defense: Math.max(5, lv50.sp_defense - 20),
        speed: Math.max(5, lv50.speed - 20),
      };

      const relevantMoves = new Map<string, number>();
      (usage.moves || []).forEach((m, mIdx) => {
        const mName = (typeof m === "string" ? m : m.name).trim().toLowerCase();
        const mPct = typeof m === "string" ? 15 : parsePct(m.usage);
        if (mPct >= 5 || mIdx < 6) relevantMoves.set(mName, mPct);
      });

      const relevantAbilities = new Set<string>();
      (usage.abilities || []).forEach((a, aIdx) => {
        const aName = (typeof a === "string" ? a : a.name).trim().toLowerCase();
        const aPct = typeof a === "string" ? 20 : parsePct(a.usage);
        if (aPct >= 10 || aIdx === 0) relevantAbilities.add(aName);
      });
      if (primaryMega?.abilities) {
        primaryMega.abilities.forEach((ma) => relevantAbilities.add(ma.trim().toLowerCase()));
      }

      const roles: Record<string, number> = {};
      if (relevantAbilities.has("drizzle")) roles.rain_setter = 1;
      if (relevantAbilities.has("drought") || relevantAbilities.has("orichalcum pulse")) roles.sun_setter = 1;
      if (relevantAbilities.has("snow warning")) roles.snow_setter = 1;
      if (relevantAbilities.has("sand stream")) roles.sand_setter = 1;

      if ((relevantMoves.get("trick room") || 0) >= 8) roles.trick_room_setter = 1;
      if ((relevantMoves.get("tailwind") || 0) >= 8) roles.tailwind_setter = 1;
      if ([...SPEED_SPREAD_MOVES].some((sm) => (relevantMoves.get(sm) || 0) >= 8)) roles.speed_control_spread = 1;
      if ((relevantMoves.get("fake out") || 0) >= 8) roles.fake_out = 1;
      if ([...REDIRECT_MOVES].some((rm) => (relevantMoves.get(rm) || 0) >= 8)) roles.redirector = 1;
      if (relevantAbilities.has("intimidate")) roles.intimidate = 1;
      if ([...PIVOT_MOVES].some((pm) => (relevantMoves.get(pm) || 0) >= 8)) roles.pivot = 1;
      if ((relevantMoves.get("wide guard") || 0) >= 6) roles.wide_guard = 1;
      if ([...PROTECT_MOVES].some((pm) => (relevantMoves.get(pm) || 0) >= 10)) roles.protect_user = 1;

      if (relevantAbilities.has("swift swim") || (relevantMoves.get("electro shot") || 0) >= 15) roles.rain_abuser = 1;
      if (relevantAbilities.has("chlorophyll") || relevantAbilities.has("solar power") || relevantAbilities.has("protosynthesis")) roles.sun_abuser = 1;
      if (relevantAbilities.has("sand rush") || relevantAbilities.has("sand force")) roles.sand_abuser = 1;
      if (
        relevantAbilities.has("slush rush") ||
        (effTypes.some((t) => t.toLowerCase() === "ice") && (relevantMoves.get("blizzard") || 0) >= 25)
      ) {
        roles.snow_abuser = 1;
      }

      if (effStats.speed <= 75) roles.trick_room_abuser = 1;
      if (effStats.speed >= 125) roles.fast_sweeper = 1;

      const isPhysical =
        effStats.attack >= effStats.sp_attack + 10 ||
        (effStats.attack >= 115 && effStats.attack >= effStats.sp_attack);
      const isSpecial =
        effStats.sp_attack >= effStats.attack + 10 ||
        (effStats.sp_attack >= 115 && effStats.sp_attack > effStats.attack);

      relevantAbilitiesPerMon.push(relevantAbilities);
      effStatsPerMon.push(effStats);

      this.entries.push({
        idx,
        name,
        nameLow,
        types: rawTypes,
        effectiveTypes: effTypes,
        baseStats: lv50,
        trueBaseStats,
        raw,
        roles,
        megaRely,
        topItemPct,
        metaScore: 0,
        tier: "C",
        isPhysical,
        isSpecial,
      });
      this.nameToIdx.set(nameLow, idx);
    });

    // Meta Centrality & Pair Matrix
    const centrality = new Float32Array(N);
    this.pairMatrix = new Float32Array(N * N);

    for (let i = 0; i < N; i++) {
      const tms = this.entries[i].raw.usageData?.teammates || [];
      tms.slice(0, 12).forEach((tm, rankIdx) => {
        const j = this.nameToIdx.get((tm.name || "").trim().toLowerCase());
        if (j === undefined || j === i) return;
        centrality[j] += Math.max(1, 12 - rankIdx);
        const bonus = Math.max(1.5, 9 - 0.65 * rankIdx);
        this.pairMatrix[i * N + j] = Math.min(14, this.pairMatrix[i * N + j] + bonus);
        this.pairMatrix[j * N + i] = Math.min(14, this.pairMatrix[j * N + i] + bonus * 0.65);
      });
    }

    let maxCent = 1;
    for (let i = 0; i < N; i++) if (centrality[i] > maxCent) maxCent = centrality[i];

    this.metaScores = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const ms = Math.log1p(centrality[i]) / Math.log1p(maxCent);
      this.metaScores[i] = ms;
      this.entries[i].metaScore = Math.round(ms * 1000) / 10;
      this.entries[i].tier = ms >= 0.78 ? "S" : ms >= 0.58 ? "A" : ms >= 0.35 ? "B" : "C";
    }

    this.typeOnehot = new Float32Array(N * 18);
    this.weakMatrix = new Float32Array(N * 18);
    this.resistMatrix = new Float32Array(N * 18);
    this.roleMatrix = new Float32Array(N * R);
    this.megaRelyVec = new Float32Array(N);
    this.physVec = new Float32Array(N);
    this.specVec = new Float32Array(N);
    this.featureSlices = new Array(N);

    for (let i = 0; i < N; i++) {
      const e = this.entries[i];
      const tIndices = e.effectiveTypes
        .map((t) => TYPE_TO_IDX[t.toLowerCase()])
        .filter((x): x is number => x !== undefined);
      if (!tIndices.length) tIndices.push(0);

      for (const ti of tIndices) this.typeOnehot[i * 18 + ti] = 1.0;

      const relAbs = relevantAbilitiesPerMon[i];
      for (let atkIdx = 0; atkIdx < 18; atkIdx++) {
        let mult = 1.0;
        for (const defIdx of tIndices) mult *= TYPE_MATRIX[atkIdx * 18 + defIdx];
        const atkName = ALL_TYPES[atkIdx];
        for (const [abName, immType] of Object.entries(IMMUNITY_ABILITIES)) {
          if (immType === atkName && relAbs.has(abName)) {
            mult = 0.0;
            break;
          }
        }
        if (mult >= 2.0) this.weakMatrix[i * 18 + atkIdx] = 1.0;
        else if (mult <= 0.5) this.resistMatrix[i * 18 + atkIdx] = 1.0;
      }

      for (let rIdx = 0; rIdx < R; rIdx++) {
        if (e.roles[ALL_ROLES[rIdx]] > 0) this.roleMatrix[i * R + rIdx] = 1.0;
      }

      this.megaRelyVec[i] = e.megaRely ? 1.0 : 0.0;
      this.physVec[i] = e.isPhysical ? 1.0 : 0.0;
      this.specVec[i] = e.isSpecial ? 1.0 : 0.0;

      const es = effStatsPerMon[i];
      const feat = new Float32Array(this.featDim);
      feat.set(this.typeOnehot.subarray(i * 18, (i + 1) * 18), 0);
      feat.set(this.roleMatrix.subarray(i * R, (i + 1) * R), 18);
      const stOffset = 18 + R;
      feat[stOffset + 0] = Math.min(1, es.hp / 260);
      feat[stOffset + 1] = Math.min(1, es.attack / 220);
      feat[stOffset + 2] = Math.min(1, es.defense / 220);
      feat[stOffset + 3] = Math.min(1, es.sp_attack / 220);
      feat[stOffset + 4] = Math.min(1, es.sp_defense / 220);
      feat[stOffset + 5] = Math.min(1, es.speed / 220);
      feat[stOffset + 6] = Math.min(1, this.metaScores[i]);
      this.featureSlices[i] = feat;
    }
  }

  /**
   * Exact 1:1 port of backend/scoring.py score_combinations_batch for a 6-index team.
   */
  scoreTeamIndices(team: readonly number[]): number {
    const N = this.numPokemon;
    const R = ALL_ROLES.length;

    let uniqueTypes = 0;
    let stackedTypes = 0;
    let unmitigated3 = 0;
    let mitigated3 = 0;
    let severe4Plus = 0;
    let wellCovered = 0;

    let hasFire = false;
    let hasWater = false;
    let hasGrass = false;
    let hasDragon = false;
    let hasFairy = false;
    let hasSteel = false;
    let waterCount = 0;
    let rockGroundSteelCount = 0;

    for (let ti = 0; ti < 18; ti++) {
      let tc = 0;
      let wc = 0;
      let rc = 0;
      for (let s = 0; s < 6; s++) {
        const m = team[s] * 18 + ti;
        tc += this.typeOnehot[m];
        wc += this.weakMatrix[m];
        rc += this.resistMatrix[m];
      }
      if (tc > 0) {
        uniqueTypes++;
        if (ti === 1) hasFire = true;
        else if (ti === 2) {
          hasWater = true;
          waterCount = tc;
        } else if (ti === 4) hasGrass = true;
        else if (ti === 8 || ti === 12 || ti === 16) {
          rockGroundSteelCount += tc;
          if (ti === 16) hasSteel = true;
        } else if (ti === 14) hasDragon = true;
        else if (ti === 17) hasFairy = true;
      }
      if (tc > 2) stackedTypes += tc - 2;
      if (wc === 3 && rc < 2) unmitigated3++;
      else if (wc === 3 && rc >= 2) mitigated3++;
      else if (wc >= 4) severe4Plus++;
      if (wc <= 2 && rc >= 2) wellCovered++;
    }

    const hasFwg = hasFire && hasWater && hasGrass ? 1 : 0;
    const hasDfs = hasDragon && hasFairy && hasSteel ? 1 : 0;

    const defensiveScore =
      85 +
      uniqueTypes * 7.5 +
      wellCovered * 2.5 +
      hasFwg * 28 +
      hasDfs * 28 -
      stackedTypes * 55 -
      mitigated3 * 14 -
      unmitigated3 * 42 -
      severe4Plus * 95;

    const rCounts = new Float32Array(R);
    let physCnt = 0;
    let specCnt = 0;
    let megaCnt = 0;
    let viabilitySum = 0;

    for (let s = 0; s < 6; s++) {
      const ci = team[s];
      const rBase = ci * R;
      for (let r = 0; r < R; r++) rCounts[r] += this.roleMatrix[rBase + r];
      physCnt += this.physVec[ci];
      specCnt += this.specVec[ci];
      megaCnt += this.megaRelyVec[ci];
      viabilitySum += this.metaScores[ci];
    }

    const rRainSet = rCounts[0];
    const rSunSet = rCounts[1];
    const rSnowSet = rCounts[2];
    const rSandSet = rCounts[3];
    const rTrSet = rCounts[4];
    const rTwSet = rCounts[5];
    const rSpSpread = rCounts[6];
    const rFakeOut = rCounts[7];
    const rRedir = rCounts[8];
    const rIntim = rCounts[9];
    const rPivot = rCounts[10];
    const rWg = rCounts[11];
    const rRainAb = rCounts[12];
    const rSunAb = rCounts[13];
    const rSandAb = rCounts[14];
    const rSnowAb = rCounts[15];
    const rTrAb = rCounts[16];
    const rFast = rCounts[17];
    const rProt = rCounts[18];

    const hasSpeedCtrl = rTrSet + rTwSet >= 1 ? 1 : 0;
    const dualSpeedCtrl = rTrSet + rTwSet + rSpSpread * 0.5 >= 2 ? 1 : 0;
    const noSpeedCtrl = rTrSet + rTwSet + rSpSpread === 0 ? 1 : 0;
    const balancedOffense = physCnt >= 2 && specCnt >= 2 ? 1 : 0;
    const lopsidedOffense = physCnt === 0 || specCnt === 0 ? 1 : 0;

    const roleScore =
      hasSpeedCtrl * 42 +
      dualSpeedCtrl * 18 -
      noSpeedCtrl * 55 +
      (rFakeOut >= 1 ? 32 : 0) +
      (rIntim >= 1 ? 26 : 0) +
      (rRedir >= 1 ? 22 : 0) +
      (rPivot >= 1 ? 18 : 0) +
      (rWg >= 1 ? 12 : 0) +
      Math.min(rProt, 4) * 6 -
      (rProt === 0 ? 40 : 0) +
      balancedOffense * 28 -
      lopsidedOffense * 45;

    const weatherTypes =
      (rRainSet > 0 ? 1 : 0) +
      (rSunSet > 0 ? 1 : 0) +
      (rSnowSet > 0 ? 1 : 0) +
      (rSandSet > 0 ? 1 : 0);
    const weatherConflict = Math.max(0, weatherTypes - 1);

    const rainSyn = rRainSet > 0 && rRainAb > 0 ? 52 : 0;
    const sunSyn = rSunSet > 0 && rSunAb > 0 ? 52 : 0;
    const sandSyn = rSandSet > 0 && (rSandAb > 0 || rockGroundSteelCount >= 2) ? 42 : 0;
    const snowSyn = rSnowSet > 0 && rSnowAb >= 1 ? 45 : 0;

    const sunAntiWater = rSunSet > 0 && rRainSet === 0 && (rRainAb > 0 || waterCount >= 2) ? 65 : 0;
    const rainAntiSun = rRainSet > 0 && rSunSet === 0 && rSunAb > 0 ? 65 : 0;

    const trSyn = rTrSet > 0 && rTrAb >= 2 ? 45 : 0;
    const twSyn = rTwSet > 0 && rFast >= 1 ? 30 : 0;
    const trSpeedClash = rTrSet > 0 && rTwSet === 0 && rFast >= 3 ? 40 : 0;

    const oneMegaBonus = megaCnt === 1 ? 22 : 0;
    const twoMegaPen = megaCnt === 2 ? 20 : 0;
    const excessMegaPen = Math.max(0, megaCnt - 2) * 115;

    let pairSum = 0;
    for (let a = 0; a < 6; a++) {
      const rowOffset = team[a] * N;
      for (let b = a + 1; b < 6; b++) {
        pairSum += this.pairMatrix[rowOffset + team[b]];
      }
    }
    const pairSynergy = Math.min(95, pairSum * 0.85);

    const synergyScore =
      rainSyn +
      sunSyn +
      sandSyn +
      snowSyn -
      sunAntiWater -
      rainAntiSun +
      trSyn +
      twSyn -
      trSpeedClash +
      oneMegaBonus -
      twoMegaPen -
      excessMegaPen -
      weatherConflict * 135 +
      pairSynergy;

    const viabilityScore = viabilitySum * 12.5;
    return defensiveScore + roleScore + synergyScore + viabilityScore;
  }

  detectArchetype(team: readonly number[]): string {
    const R = ALL_ROLES.length;
    const rc = new Float32Array(R);
    for (const ci of team) {
      for (let r = 0; r < R; r++) rc[r] += this.roleMatrix[ci * R + r];
    }
    if (rc[0] > 0 && rc[12] > 0) return "Rain Offense";
    if (rc[1] > 0 && rc[13] > 0) return "Sun Offense";
    if (rc[4] > 0 && rc[5] > 0) return "TailRoom Dual Speed";
    if (rc[4] > 0 && rc[16] >= 2) return "Hard Trick Room";
    if (rc[4] > 0) return "Semi-Trick Room";
    if (rc[3] > 0) return "Sand Balance";
    if (rc[2] > 0) return "Aurora Snow Core";
    if (rc[5] > 0) return "Tailwind Offense";
    return "Balanced Goodstuff";
  }

  evaluateDetailed(team: readonly number[]) {
    const padded = [...team];
    while (padded.length < 6 && padded.length > 0) padded.push(padded[padded.length - 1]);
    const arr = padded.slice(0, 6);

    const uniqueTypes: string[] = [];
    const sharedWeaknesses: { type: string; weakCount: number; resistCount: number }[] = [];
    const breakdown: string[] = [];

    let stackedTypes = 0;
    let unmitigated3 = 0;
    let mitigated3 = 0;
    let severe4Plus = 0;
    let wellCovered = 0;
    const typeCounts = new Float32Array(18);

    for (let ti = 0; ti < 18; ti++) {
      let tc = 0;
      let wc = 0;
      let rc = 0;
      for (const ci of arr) {
        tc += this.typeOnehot[ci * 18 + ti];
        wc += this.weakMatrix[ci * 18 + ti];
        rc += this.resistMatrix[ci * 18 + ti];
      }
      typeCounts[ti] = tc;
      if (tc > 0) uniqueTypes.push(ALL_TYPES[ti]);
      if (tc > 2) stackedTypes += tc - 2;
      if (wc <= 2 && rc >= 2) wellCovered++;
      if (wc >= 3) {
        const tLabel = ALL_TYPES[ti].charAt(0).toUpperCase() + ALL_TYPES[ti].slice(1);
        sharedWeaknesses.push({ type: tLabel, weakCount: wc, resistCount: rc });
        if (wc >= 4) {
          severe4Plus++;
          breakdown.push(`-95 Critical Shared ${tLabel} Weakness (${wc} weak, ${rc} resist)`);
        } else if (rc < 2) {
          unmitigated3++;
          breakdown.push(`-42 Unmitigated ${tLabel} Weakness (${wc} weak, ${rc} resist)`);
        } else {
          mitigated3++;
          breakdown.push(`-14 ${tLabel} Weakness Covered by ${rc} Resists`);
        }
      }
    }

    const hasFwg = typeCounts[1] > 0 && typeCounts[2] > 0 && typeCounts[4] > 0;
    const hasDfs = typeCounts[14] > 0 && typeCounts[17] > 0 && typeCounts[16] > 0;
    if (hasFwg) breakdown.push("+28 Fire / Water / Grass Core");
    if (hasDfs) breakdown.push("+28 Dragon / Fairy / Steel Core");
    breakdown.push(`+${Math.round(uniqueTypes.length * 7.5)} Type Diversity (${uniqueTypes.length} unique types)`);

    const totalScore = this.scoreTeamIndices(arr);
    const defensiveSub = Math.max(
      0,
      85 +
        uniqueTypes.length * 7.5 +
        wellCovered * 2.5 +
        (hasFwg ? 28 : 0) +
        (hasDfs ? 28 : 0) -
        stackedTypes * 55 -
        mitigated3 * 14 -
        unmitigated3 * 42 -
        severe4Plus * 95
    );

    const R = ALL_ROLES.length;
    const roleLabels: [string, string][] = [
      ["fake_out", "Fake Out"],
      ["tailwind_setter", "Tailwind"],
      ["trick_room_setter", "Trick Room"],
      ["intimidate", "Intimidate"],
      ["redirector", "Redirection"],
      ["pivot", "Pivot"],
      ["wide_guard", "Wide Guard"],
    ];
    const coveredRoles: string[] = [];
    for (const [rKey, rLabel] of roleLabels) {
      const ri = ROLE_TO_IDX[rKey];
      if (arr.some((ci) => this.roleMatrix[ci * R + ri] > 0)) {
        coveredRoles.push(rLabel);
        breakdown.push(`Role Covered: ${rLabel}`);
      }
    }

    const topPairs: { pv: number; a: string; b: string }[] = [];
    for (let a = 0; a < 6; a++) {
      for (let b = a + 1; b < 6; b++) {
        const pv = this.pairMatrix[arr[a] * this.numPokemon + arr[b]];
        if (pv >= 8) {
          topPairs.push({ pv, a: this.entries[arr[a]].name, b: this.entries[arr[b]].name });
        }
      }
    }
    topPairs.sort((x, y) => y.pv - x.pv);
    for (const tp of topPairs.slice(0, 3)) {
      breakdown.push(`+${Math.round(tp.pv * 0.85)} Ladder Core: ${tp.a} + ${tp.b}`);
    }

    const viabilitySub = arr.reduce((s, ci) => s + this.metaScores[ci] * 12.5, 0);
    const synAndRoles = totalScore - defensiveSub - viabilitySub;
    const roleSub = Math.max(0, Math.min(160, synAndRoles * 0.52));
    const synergySub = Math.max(0, synAndRoles - roleSub);

    return {
      score: Math.round(defensiveSub * 10) / 10,
      totalScore: Math.round(totalScore * 10) / 10,
      subscores: {
        defensive: Math.round(defensiveSub * 10) / 10,
        roles: Math.round(roleSub * 10) / 10,
        synergy: Math.round(synergySub * 10) / 10,
        viability: Math.round(viabilitySub * 10) / 10,
      },
      uniqueTypes,
      coveredRoles,
      sharedWeaknesses,
      breakdown,
    };
  }

  enrichBuilds(team: readonly number[]) {
    const entries = team.map((ci) => this.entries[ci]);

    // Pick single designated Mega slot
    let designatedMegaSlot = -1;
    let bestMegaWeight = -1;
    entries.forEach((e, slotIdx) => {
      const items = (e.raw.usageData?.items || []).map((x) =>
        typeof x === "string" ? { name: x, usage: "0%" } : x
      );
      for (const it of items.slice(0, 2)) {
        if (isMegaStone(it.name)) {
          const pct = parsePct(it.usage);
          const w = pct + e.metaScore * 0.25;
          if (pct >= 15 && w > bestMegaWeight) {
            bestMegaWeight = w;
            designatedMegaSlot = slotIdx;
          }
          break;
        }
      }
    });

    const order = entries
      .map((e, idx) => ({ idx, prio: idx === designatedMegaSlot ? 1000 : e.topItemPct }))
      .sort((a, b) => b.prio - a.prio);

    const usedItems = new Set<string>();
    const fallbacks = [
      "Sitrus Berry", "Focus Sash", "Life Orb", "Assault Vest",
      "Safety Goggles", "Clear Amulet", "Covert Cloak", "Leftovers",
      "Choice Specs", "Choice Scarf", "Rocky Helmet", "Lum Berry",
    ];
    const chosenItems: Record<number, string> = {};

    for (const { idx } of order) {
      const e = entries[idx];
      if (e.raw.requires_item) {
        chosenItems[idx] = e.raw.requires_item;
        usedItems.add(e.raw.requires_item.toLowerCase());
        continue;
      }
      const cands = (e.raw.usageData?.items || []).map((x) =>
        typeof x === "string" ? x : x.name
      );
      cands.push(...fallbacks);
      let picked = "Sitrus Berry";
      for (const c of cands) {
        const low = (c || "").trim().toLowerCase();
        if (INVALID_ITEMS.has(low) || usedItems.has(low)) continue;
        if (isMegaStone(c) && idx !== designatedMegaSlot) continue;
        picked = c.trim();
        usedItems.add(low);
        break;
      }
      chosenItems[idx] = picked;
    }

    return entries.map((e, slotIdx) => {
      const item = chosenItems[slotIdx];
      const usage = e.raw.usageData || {};
      const megaForm = resolveMegaForm(e.raw, item);

      const normList = (arr?: ({ name: string; usage: string } | string)[]) =>
        (arr || []).map((x) => (typeof x === "string" ? { name: x, usage: "" } : x));

      const absU = normList(usage.abilities);
      const movesU = normList(usage.moves);
      const itemsU = normList(usage.items);

      let moves = movesU.map((m) => m.name);
      if (item.toLowerCase() === "assault vest") {
        const nonStatus = moves.filter(
          (m) =>
            !PROTECT_MOVES.has(m.toLowerCase()) &&
            !["tailwind", "trick room", "taunt", "will-o-wisp", "thunder wave", "spore", "rage powder", "follow me", "helping hand", "parting shot", "swords dance", "nasty plot", "calm mind", "dragon dance"].includes(
              m.toLowerCase()
            )
        );
        moves = nonStatus.length >= 4 ? nonStatus.slice(0, 4) : moves.slice(0, 4);
      } else {
        moves = moves.slice(0, 4);
      }
      for (const fb of ["Protect", "Tera Blast", "Helping Hand", "Facade"]) {
        if (moves.length >= 4) break;
        if (!moves.includes(fb)) moves.push(fb);
      }

      const activeLv50 = megaForm?.stats
        ? {
            hp: Number(megaForm.stats.hp ?? e.baseStats.hp),
            attack: Number(megaForm.stats.atk ?? e.baseStats.attack),
            defense: Number(megaForm.stats.def ?? e.baseStats.defense),
            "special-attack": Number(megaForm.stats.spa ?? e.baseStats.sp_attack),
            "special-defense": Number(megaForm.stats.spd ?? e.baseStats.sp_defense),
            speed: Number(megaForm.stats.spe ?? e.baseStats.speed),
          }
        : {
            hp: e.baseStats.hp,
            attack: e.baseStats.attack,
            defense: e.baseStats.defense,
            "special-attack": e.baseStats.sp_attack,
            "special-defense": e.baseStats.sp_defense,
            speed: e.baseStats.speed,
          };

      const activeTypes =
        megaForm?.types
          ? megaForm.types.split("/").map((s) => s.trim()).filter(Boolean)
          : [...e.types];

      const isShed = e.nameLow === "shedinja";
      const statsList = [
        { name: "hp", lv50_stat: activeLv50.hp, base_stat: isShed ? 1 : Math.max(1, activeLv50.hp - 75) },
        { name: "attack", lv50_stat: activeLv50.attack, base_stat: Math.max(5, activeLv50.attack - 20) },
        { name: "defense", lv50_stat: activeLv50.defense, base_stat: Math.max(5, activeLv50.defense - 20) },
        { name: "special-attack", lv50_stat: activeLv50["special-attack"], base_stat: Math.max(5, activeLv50["special-attack"] - 20) },
        { name: "special-defense", lv50_stat: activeLv50["special-defense"], base_stat: Math.max(5, activeLv50["special-defense"] - 20) },
        { name: "speed", lv50_stat: activeLv50.speed, base_stat: Math.max(5, activeLv50.speed - 20) },
      ];

      return {
        name: e.name,
        activeForm: megaForm?.formName || e.name,
        isMega: Boolean(megaForm),
        tier: e.tier,
        metaScore: e.metaScore,
        types: activeTypes,
        baseTypes: e.types,
        roles: Object.keys(e.roles),
        build: {
          ability: absU[0]?.name || "Standard",
          megaAbility: megaForm?.abilities?.[0] || null,
          item,
          nature: usage.natures?.[0]?.name || "Adamant",
          evs: usage.evs?.[0]?.name || "32 HP / 32 Atk / 2 Spe",
          teraType: usage.teraTypes?.[0]?.name || e.types[0] || "Normal",
          moves,
        },
        options: {
          moves: movesU.slice(0, 12),
          items: itemsU.slice(0, 8),
          abilities: absU.slice(0, 4),
          natures: (usage.natures || []).slice(0, 6),
          evs: (usage.evs || []).slice(0, 6),
          teraTypes: (usage.teraTypes || []).slice(0, 6),
        },
        buildName: "champions_ladder",
        isAutoGenerated: false,
        stats: statsList,
        baseBst: Object.values(e.trueBaseStats).reduce((a, b) => a + b, 0),
      };
    });
  }
}

let _cachedCatalog: EdgePokemonCatalog | null = null;

export function getEdgeCatalog(): EdgePokemonCatalog {
  if (!_cachedCatalog) {
    _cachedCatalog = new EdgePokemonCatalog();
  }
  return _cachedCatalog;
}
