import type { OptimizedTeamResult } from "../types/api";
import { CATALOG, getCatalogEntry } from "./dex";
import {
  detectArchetypeClient,
  enrichTeamClient,
  evaluateTeamDetailedClient,
} from "./teamEvaluator";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ??
  import.meta.env.NEXT_PUBLIC_API_URL ??
  ""
).replace(/\/+$/, "");

export type BackendHealth = {
  online: boolean;
  rlModelLoaded: boolean;
  rosterCount: number;
};

export function countCombinations(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const kk = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= kk; i++) {
    result = Math.round((result * (n - kk + i)) / i);
  }
  return result;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, rlModelLoaded: false, rosterCount: CATALOG.list.length };
    const data = await res.json();
    return {
      online: true,
      rlModelLoaded: Boolean(data.rlModelLoaded),
      rosterCount: Number(data.rosterCount || CATALOG.list.length),
    };
  } catch {
    clearTimeout(timer);
    return { online: false, rlModelLoaded: false, rosterCount: CATALOG.list.length };
  }
}

/**
 * Local TypeScript Beam + Heuristic Optimizer that strictly searches ONLY combinations
 * formed from the user's 6..50 Pokémon box when FastAPI is unreachable.
 */
function optimizeTeamOffline(
  pool: string[],
  locked: string[],
  maxResults = 12
): OptimizedTeamResult[] {
  const t0 = performance.now();

  const candidatePool: string[] = [];
  const seen = new Set<string>();
  for (const n of pool) {
    const e = getCatalogEntry(n);
    if (e && !seen.has(e.name.toLowerCase()) && candidatePool.length < 50) {
      seen.add(e.name.toLowerCase());
      candidatePool.push(e.name);
    }
  }

  if (candidatePool.length < 6) {
    throw new Error("Select at least 6 Pokémon in your box to find team combinations.");
  }

  const validLocked = locked
    .map((n) => getCatalogEntry(n)?.name)
    .filter((n): n is string => Boolean(n) && candidatePool.includes(n!))
    .slice(0, 6);
  const lockedSet = new Set(validLocked.map((n) => n.toLowerCase()));

  const available = candidatePool.filter((n) => !lockedSet.has(n.toLowerCase()));
  const freeNeeded = 6 - validLocked.length;
  const totalCombos = countCombinations(available.length, freeNeeded);

  const candidates = new Map<string, { names: string[]; score: number }>();

  const registerTeam = (names: string[]) => {
    const sorted = [...names].sort();
    const key = sorted.join("|");
    if (candidates.has(key)) return candidates.get(key)!.score;
    const ev = evaluateTeamDetailedClient(sorted);
    const score = ev.totalScore ?? ev.score;
    candidates.set(key, { names: sorted, score });
    return score;
  };

  if (freeNeeded <= 0) {
    registerTeam(validLocked.slice(0, 6));
  } else if (totalCombos <= 3000) {
    // Exact enumeration across the user's box
    const combo = (start: number, acc: string[]) => {
      if (acc.length === freeNeeded) {
        registerTeam([...validLocked, ...acc]);
        return;
      }
      for (let i = start; i <= available.length - (freeNeeded - acc.length); i++) {
        acc.push(available[i]);
        combo(i + 1, acc);
        acc.pop();
      }
    };
    combo(0, []);
  } else {
    // Sample 500 box combinations + 1-swap hill climbing strictly within candidatePool
    for (let s = 0; s < 500; s++) {
      const shuffled = [...available];
      for (let i = 0; i < freeNeeded; i++) {
        const j = i + Math.floor(Math.random() * (shuffled.length - i));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      registerTeam([...validLocked, ...shuffled.slice(0, freeNeeded)]);
    }

    const topSeeds = [...candidates.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 16);

    for (const seed of topSeeds) {
      let bestNames = [...seed.names];
      let bestSc = seed.score;
      for (let slot = 0; slot < 6; slot++) {
        if (lockedSet.has(bestNames[slot].toLowerCase())) continue;
        for (const cand of available) {
          if (bestNames.includes(cand)) continue;
          const next = [...bestNames];
          next[slot] = cand;
          const sc = registerTeam(next);
          if (sc > bestSc) {
            bestSc = sc;
            bestNames = next;
          }
        }
      }
    }
  }

  const sortedAll = [...candidates.values()].sort((a, b) => b.score - a.score);
  const selected: { names: string[]; score: number; arch: string }[] = [];
  const archCounts: Record<string, number> = {};
  const maxShared = validLocked.length < 5 ? Math.max(4, validLocked.length + 2) : 5;

  for (const item of sortedAll) {
    const arch = detectArchetypeClient(item.names);
    const tooClose = selected.some(
      (prev) => prev.names.filter((n) => item.names.includes(n)).length > maxShared
    );
    if (!tooClose && (archCounts[arch] || 0) < 3) {
      archCounts[arch] = (archCounts[arch] || 0) + 1;
      selected.push({ ...item, arch });
      if (selected.length >= maxResults) break;
    }
  }

  if (selected.length < maxResults) {
    for (const item of sortedAll) {
      if (selected.some((s) => s.names.join("|") === item.names.join("|"))) continue;
      selected.push({ ...item, arch: detectArchetypeClient(item.names) });
      if (selected.length >= maxResults) break;
    }
  }

  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;
  return selected.map((sel) => ({
    archetype: sel.arch,
    team: enrichTeamClient(sel.names),
    score: sel.score,
    evaluation: evaluateTeamDetailedClient(sel.names),
    meta: {
      elapsedMs,
      poolSize: candidatePool.length,
      totalCombinations: totalCombos,
      engine: "local" as const,
    },
  }));
}

export async function optimizeTeam(
  box: string[],
  lockedPokemon: string[] = []
): Promise<{ results: OptimizedTeamResult[]; usedFallback: boolean }> {
  const safeBox = box.filter((n) => typeof n === "string" && n.trim() !== "").slice(0, 50);
  const safeLocked = lockedPokemon.filter(
    (n) => typeof n === "string" && n.trim() !== "" && safeBox.includes(n)
  );

  try {
    const response = await fetch(`${API_BASE_URL}/api/optimize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pokemon_pool: safeBox,
        locked_pokemon: safeLocked,
        max_results: 12,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const detail = errorData?.detail || response.statusText;
      throw new Error(detail);
    }

    const rawResults: OptimizedTeamResult[] = await response.json();
    const tagged = rawResults.map((r) => ({
      ...r,
      meta: {
        elapsedMs: r.meta?.elapsedMs ?? 0,
        poolSize: r.meta?.poolSize ?? safeBox.length,
        totalCombinations: r.meta?.totalCombinations,
        engine: "server" as const,
      },
    }));
    return { results: tagged, usedFallback: false };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err || "");
    if (err instanceof TypeError || msg.toLowerCase().includes("fetch")) {
      const fallback = optimizeTeamOffline(safeBox, safeLocked, 12);
      return { results: fallback, usedFallback: true };
    }
    throw err;
  }
}
