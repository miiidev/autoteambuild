import {
  ALL_TYPES,
  CATALOG,
  buildMemberFromCatalog,
  getCatalogEntry,
  getDefensiveMultiplier,
  isMegaStone,
  parseUsagePct,
} from "./dex";
import type { EnrichedTeamMember } from "../types/pokemon";
import type { SharedWeakness, TeamEvaluation } from "../types/api";

export function evaluateTeamDetailedClient(teamNames: string[]): TeamEvaluation {
  const entries = teamNames
    .map((n) => getCatalogEntry(n))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));

  if (entries.length === 0) {
    return {
      score: 0,
      totalScore: 0,
      subscores: { defensive: 0, roles: 0, synergy: 0, viability: 0 },
      uniqueTypes: [],
      coveredRoles: [],
      sharedWeaknesses: [],
      breakdown: [],
    };
  }

  const typeCounts: Record<string, number> = {};
  const uniqueTypes = new Set<string>();
  for (const e of entries) {
    for (const t of e.effectiveTypes) {
      const low = t.toLowerCase();
      uniqueTypes.add(low);
      typeCounts[low] = (typeCounts[low] || 0) + 1;
    }
  }

  let stackedTypes = 0;
  for (const c of Object.values(typeCounts)) {
    if (c > 2) stackedTypes += c - 2;
  }

  let unmitigated3 = 0;
  let mitigated3 = 0;
  let severe4Plus = 0;
  let wellCovered = 0;
  const sharedWeaknesses: SharedWeakness[] = [];
  const breakdown: string[] = [];

  for (const atk of ALL_TYPES) {
    let weak = 0;
    let resist = 0;
    for (const e of entries) {
      const mult = getDefensiveMultiplier(atk, e.effectiveTypes, e.topAbility);
      if (mult >= 2) weak++;
      else if (mult <= 0.5) resist++;
    }
    if (weak <= 2 && resist >= 2) wellCovered++;
    if (weak >= 3) {
      sharedWeaknesses.push({ type: atk, weakCount: weak, resistCount: resist });
      if (weak >= 4) {
        severe4Plus++;
        breakdown.push(`-95 Critical Shared ${atk} Weakness (${weak} weak, ${resist} resist)`);
      } else if (resist < 2) {
        unmitigated3++;
        breakdown.push(`-42 Unmitigated ${atk} Weakness (${weak} weak, ${resist} resist)`);
      } else {
        mitigated3++;
        breakdown.push(`-14 ${atk} Weakness Covered by ${resist} Resists`);
      }
    }
  }

  const hasFwg = Boolean(typeCounts.fire && typeCounts.water && typeCounts.grass);
  const hasDfs = Boolean(typeCounts.dragon && typeCounts.fairy && typeCounts.steel);
  if (hasFwg) breakdown.push("+28 Fire / Water / Grass Core");
  if (hasDfs) breakdown.push("+28 Dragon / Fairy / Steel Core");

  const defensive = Math.max(
    0,
    85 +
      uniqueTypes.size * 7.5 +
      wellCovered * 2.5 +
      (hasFwg ? 28 : 0) +
      (hasDfs ? 28 : 0) -
      stackedTypes * 55 -
      mitigated3 * 14 -
      unmitigated3 * 42 -
      severe4Plus * 95
  );

  const roleSet = new Set<string>();
  entries.forEach((e) => e.roles.forEach((r) => roleSet.add(r)));

  const hasSpeed = roleSet.has("Tailwind") || roleSet.has("Trick Room");
  let rolesScore = 0;
  if (hasSpeed) rolesScore += 42;
  else if (entries.length >= 6) rolesScore -= 55;
  if (roleSet.has("Fake Out")) rolesScore += 32;
  if (roleSet.has("Intimidate")) rolesScore += 26;
  if (roleSet.has("Redirect")) rolesScore += 22;
  if (roleSet.has("Pivot")) rolesScore += 18;
  if (roleSet.has("Wide Guard")) rolesScore += 12;
  const protCount = entries.filter((e) => e.roles.includes("Protect")).length;
  rolesScore += Math.min(4, protCount) * 6;
  if (entries.length >= 6 && protCount === 0) rolesScore -= 40;

  let phys = 0;
  let spec = 0;
  for (const e of entries) {
    if (e.lv50Stats.attack >= e.lv50Stats.sp_attack) phys++;
    else spec++;
  }
  if (phys >= 2 && spec >= 2) rolesScore += 28;
  else if (entries.length >= 6 && (phys === 0 || spec === 0)) rolesScore -= 45;

  let pairSum = 0;
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i].name.toLowerCase();
      const b = entries[j].name.toLowerCase();
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      pairSum += CATALOG.pairScores.get(k) || 0;
    }
  }
  let synergy = Math.min(95, pairSum * 0.85);
  const megaCount = entries.filter((e) => e.megaRely).length;
  if (megaCount === 1) synergy += 22;
  else if (megaCount === 2) synergy -= 20;
  else if (megaCount > 2) synergy -= (megaCount - 2) * 115;

  const weathers = ["Rain", "Sun", "Snow", "Sand"].filter((w) => roleSet.has(w));
  if (weathers.length > 1) synergy -= (weathers.length - 1) * 135;

  const viability = entries.reduce((acc, e) => acc + (e.metaScore / 100) * 12.5, 0);
  const totalScore = Math.round((defensive + rolesScore + synergy + viability) * 10) / 10;

  const coveredRoles = [
    "Fake Out",
    "Tailwind",
    "Trick Room",
    "Intimidate",
    "Redirect",
    "Pivot",
    "Wide Guard",
    "Rain",
    "Sun",
    "Sand",
    "Snow",
  ].filter((r) => roleSet.has(r));

  return {
    score: Math.round(defensive * 10) / 10,
    totalScore,
    subscores: {
      defensive: Math.round(defensive * 10) / 10,
      roles: Math.round(Math.max(0, rolesScore) * 10) / 10,
      synergy: Math.round(Math.max(0, synergy) * 10) / 10,
      viability: Math.round(viability * 10) / 10,
    },
    uniqueTypes: Array.from(uniqueTypes),
    coveredRoles,
    sharedWeaknesses,
    breakdown,
  };
}

export function detectArchetypeClient(teamNames: string[]): string {
  const entries = teamNames
    .map((n) => getCatalogEntry(n))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const roles = new Set<string>();
  entries.forEach((e) => e.roles.forEach((r) => roles.add(r)));
  const slowCount = entries.filter((e) => e.lv50Stats.speed <= 75).length;

  if (roles.has("Rain")) return "Rain Offense";
  if (roles.has("Sun")) return "Sun Offense";
  if (roles.has("Trick Room") && roles.has("Tailwind")) return "TailRoom Dual Speed";
  if (roles.has("Trick Room") && slowCount >= 2) return "Hard Trick Room";
  if (roles.has("Trick Room")) return "Semi-Trick Room";
  if (roles.has("Sand")) return "Sand Balance";
  if (roles.has("Snow")) return "Aurora Snow Core";
  if (roles.has("Tailwind")) return "Tailwind Offense";
  return "Balanced Goodstuff";
}

export function enrichTeamClient(teamNames: string[]): EnrichedTeamMember[] {
  const entries = teamNames.map((n) => getCatalogEntry(n));

  // Designate max 1 primary Mega slot
  let bestMegaSlot = -1;
  let bestMegaScore = -1;
  entries.forEach((e, idx) => {
    if (!e) return;
    const items = (e.raw.usageData?.items || []).map((x) =>
      typeof x === "string" ? { name: x, usage: "0%" } : x
    );
    for (const it of items.slice(0, 2)) {
      if (isMegaStone(it.name)) {
        const sc = parseUsagePct(it.usage) + e.metaScore * 0.25;
        if (sc > bestMegaScore && parseUsagePct(it.usage) >= 15) {
          bestMegaScore = sc;
          bestMegaSlot = idx;
        }
      }
    }
  });

  const usedItems = new Set<string>();
  const fallbacks = [
    "Sitrus Berry", "Focus Sash", "Life Orb", "Assault Vest",
    "Safety Goggles", "Clear Amulet", "Covert Cloak", "Leftovers",
    "Choice Specs", "Choice Scarf", "Rocky Helmet", "Lum Berry",
  ];

  const order = entries
    .map((e, idx) => {
      const firstItem = e?.raw.usageData?.items?.[0];
      return {
        idx,
        prio:
          idx === bestMegaSlot
            ? 1000
            : parseUsagePct(typeof firstItem === "string" ? "0%" : firstItem?.usage),
      };
    })
    .sort((a, b) => b.prio - a.prio);

  const chosenItems: Record<number, string> = {};
  for (const { idx } of order) {
    const e = entries[idx];
    if (!e) continue;
    const cands: string[] = (e.raw.usageData?.items || []).map((i) =>
      typeof i === "string" ? i : String(i.name)
    );
    cands.push(...fallbacks);
    let picked = "Sitrus Berry";
    for (const c of cands) {
      const low = c.toLowerCase().trim();
      if (!low || usedItems.has(low)) continue;
      if (isMegaStone(c) && idx !== bestMegaSlot) continue;
      picked = c;
      usedItems.add(low);
      break;
    }
    chosenItems[idx] = picked;
  }

  return teamNames
    .map((n, idx) => buildMemberFromCatalog(n, chosenItems[idx]))
    .filter((m): m is EnrichedTeamMember => Boolean(m));
}
