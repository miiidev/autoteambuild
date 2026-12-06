import { getEdgeCatalog } from "./catalog";
import { getEdgePolicy } from "./rlPolicy";

interface Env {
  ASSETS?: { fetch: (req: Request) => Promise<Response> };
}

interface DraftRequestBody {
  pokemon_pool?: string[];
  locked_pokemon?: string[];
  max_results?: number;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
    },
  });
}

function nChooseK(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const kk = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= kk; i++) {
    res = Math.round((res * (n - kk + i)) / i);
  }
  return res;
}

// Up to 1,500 combinations (e.g., 13-Pokémon box = 1,716; 12-Pokémon = 924) is enumerated
// 100% exhaustively in <2ms; larger boxes use RL + 1-swap Beam to stay well inside
// Cloudflare Workers Free-Tier CPU limits.
const MAX_EDGE_EXHAUSTIVE = 1500;

function handleOptimize(body: DraftRequestBody): Response {
  const t0 = performance.now();
  const catalog = getEdgeCatalog();
  const policy = getEdgePolicy();

  const rawPool = Array.isArray(body.pokemon_pool) ? body.pokemon_pool : [];
  const rawLocked = Array.isArray(body.locked_pokemon) ? body.locked_pokemon : [];
  const maxResults = Math.min(24, Math.max(1, Number(body.max_results ?? 12)));

  const lockedCat: number[] = [];
  for (const name of rawLocked) {
    if (!name || !name.trim()) continue;
    const idx = catalog.nameToIdx.get(name.trim().toLowerCase());
    if (idx === undefined) {
      return jsonResponse({ detail: `Unrecognized locked Pokémon: ${name}` }, 400);
    }
    if (!lockedCat.includes(idx)) lockedCat.push(idx);
  }
  if (lockedCat.length > 6) {
    return jsonResponse({ detail: "Cannot lock more than 6 Pokémon." }, 400);
  }

  const poolCat: number[] = [];
  const seenPool = new Set<number>();
  for (const name of rawPool) {
    if (!name || !name.trim()) continue;
    const idx = catalog.nameToIdx.get(name.trim().toLowerCase());
    if (idx !== undefined && !seenPool.has(idx)) {
      seenPool.add(idx);
      poolCat.push(idx);
    }
  }
  for (const li of lockedCat) {
    if (!seenPool.has(li)) {
      seenPool.add(li);
      poolCat.unshift(li);
    }
  }

  const boundedPool = poolCat.slice(0, 50);
  if (boundedPool.length < 6) {
    return jsonResponse(
      {
        detail: `Select at least 6 Pokémon in your box (up to 50 max) to synthesize combinations; currently ${boundedPool.length}.`,
      },
      400
    );
  }

  const lockedSet = new Set<number>(lockedCat);
  const availableCat = boundedPool.filter((i) => !lockedSet.has(i));
  const freeNeeded = 6 - lockedCat.length;
  const totalCombos = freeNeeded > 0 ? nChooseK(availableCat.length, freeNeeded) : 1;

  const candidateMap = new Map<string, { team: number[]; score: number }>();
  const addCandidate = (rawTeam: number[]): number => {
    const sorted = [...rawTeam].sort((a, b) => a - b);
    const key = sorted.join(",");
    const existing = candidateMap.get(key);
    if (existing) return existing.score;
    const score = catalog.scoreTeamIndices(sorted);
    candidateMap.set(key, { team: sorted, score });
    return score;
  };

  if (freeNeeded <= 0) {
    addCandidate(lockedCat.slice(0, 6));
  } else if (totalCombos <= MAX_EDGE_EXHAUSTIVE) {
    const acc: number[] = [];
    const walk = (start: number) => {
      if (acc.length === freeNeeded) {
        addCandidate([...lockedCat, ...acc]);
        return;
      }
      const limit = availableCat.length - (freeNeeded - acc.length);
      for (let i = start; i <= limit; i++) {
        acc.push(availableCat[i]);
        walk(i + 1);
        acc.pop();
      }
    };
    walk(0);
  } else {
    // 1. Equivariant MaskablePPO neural rollouts (1 deterministic + 5 temperature-varied)
    const rlTeams = policy.runRollouts(
      boundedPool,
      lockedCat,
      (ci) => catalog.featureSlices[ci],
      6
    );
    for (const t of rlTeams) addCandidate(t);

    // 2. Stratified random sampling within user's box
    for (let s = 0; s < 240; s++) {
      const copy = [...availableCat];
      for (let i = 0; i < freeNeeded; i++) {
        const j = i + Math.floor(Math.random() * (copy.length - i));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      addCandidate([...lockedCat, ...copy.slice(0, freeNeeded)]);
    }

    // 3. 1-Swap Local Beam / Hill-Climb Refinement on top 7 distinct seeds
    const topSeeds = [...candidateMap.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 7);

    for (const seed of topSeeds) {
      let curTeam = [...seed.team];
      let curBest = seed.score;
      for (let slot = 0; slot < 6; slot++) {
        if (lockedSet.has(curTeam[slot])) continue;
        for (const cand of availableCat) {
          if (curTeam.includes(cand)) continue;
          const trial = [...curTeam];
          trial[slot] = cand;
          const sc = addCandidate(trial);
          if (sc > curBest) {
            curBest = sc;
            curTeam = trial;
          }
        }
      }
    }
  }

  const sortedAll = [...candidateMap.values()].sort((a, b) => b.score - a.score);
  const maxSharedAllowed = lockedCat.length < 5 ? Math.max(4, lockedCat.length + 2) : 5;
  const maxPerArchetype = 3;

  const selected: { team: number[]; score: number; arch: string }[] = [];
  const deferred: { team: number[]; score: number; arch: string }[] = [];
  const archCounts: Record<string, number> = {};

  for (const item of sortedAll) {
    const arch = catalog.detectArchetype(item.team);
    const tooSimilar = selected.some(
      (prev) => prev.team.filter((x) => item.team.includes(x)).length > maxSharedAllowed
    );
    if (!tooSimilar && (archCounts[arch] || 0) < maxPerArchetype) {
      archCounts[arch] = (archCounts[arch] || 0) + 1;
      selected.push({ ...item, arch });
      if (selected.length >= maxResults) break;
    } else {
      deferred.push({ ...item, arch });
    }
  }

  if (selected.length < maxResults) {
    for (const item of deferred) {
      const tooSimilar = selected.some(
        (prev) => prev.team.filter((x) => item.team.includes(x)).length >= 5
      );
      if (!tooSimilar || lockedCat.length >= 5) {
        selected.push(item);
        if (selected.length >= maxResults) break;
      }
    }
  }

  if (selected.length < maxResults) {
    const chosenKeys = new Set(selected.map((s) => s.team.join(",")));
    for (const item of deferred) {
      const k = item.team.join(",");
      if (!chosenKeys.has(k)) {
        selected.push(item);
        chosenKeys.add(k);
        if (selected.length >= maxResults) break;
      }
    }
  }

  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;

  const payload = selected.map((sel) => ({
    archetype: sel.arch,
    team: catalog.enrichBuilds(sel.team),
    score: Math.round(sel.score * 10) / 10,
    evaluation: catalog.evaluateDetailed(sel.team),
    meta: {
      elapsedMs,
      poolSize: boundedPool.length,
      totalCombinations: totalCombos,
    },
  }));

  return jsonResponse(payload);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      const catalog = getEdgeCatalog();
      getEdgePolicy();
      return jsonResponse({
        status: "ok",
        engine: "Cloudflare Edge Worker (Equivariant MaskablePPO + Beam v2)",
        rlModelLoaded: true,
        rosterCount: catalog.numPokemon,
      });
    }

    if (url.pathname === "/api/optimize" && request.method === "POST") {
      try {
        const body = (await request.json()) as DraftRequestBody;
        return handleOptimize(body);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Invalid JSON request body.";
        return jsonResponse({ detail: msg }, 400);
      }
    }

    if (url.pathname === "/api/evaluate" && request.method === "POST") {
      try {
        const body = (await request.json()) as { team?: string[] };
        const catalog = getEdgeCatalog();
        const indices = (body.team || [])
          .map((n) => catalog.nameToIdx.get(String(n || "").trim().toLowerCase()))
          .filter((x): x is number => x !== undefined);
        if (!indices.length) {
          return jsonResponse({ detail: "No recognized Pokémon provided." }, 400);
        }
        const evaluation = catalog.evaluateDetailed(indices);
        return jsonResponse({
          archetype: catalog.detectArchetype(indices),
          team: catalog.enrichBuilds(indices),
          score: evaluation.totalScore,
          evaluation,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Invalid request.";
        return jsonResponse({ detail: msg }, 400);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ detail: "Not found" }, 404);
  },
};
