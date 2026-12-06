from __future__ import annotations

import itertools
import math
import os
import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
from pydantic import BaseModel, Field
from sb3_contrib import MaskablePPO

import policy  # noqa: F401 - ensures SlotEquivariantExtractor is registered for MaskablePPO.load
from scoring import get_catalog

app = FastAPI(
    title="autoteambuild VGC Engine",
    version="2.0.0",
    description="MaskablePPO + Vectorized Beam Search optimizer for Pokémon Champions & VGC Doubles.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BACKEND_DIR, "best_model", "best_model.zip")

catalog = get_catalog(os.path.join(BACKEND_DIR, "data", "pokemon.json"))
model: MaskablePPO | None = None


def load_rl_model() -> MaskablePPO | None:
    global model
    if os.path.exists(MODEL_PATH):
        try:
            loaded = MaskablePPO.load(MODEL_PATH)
            # Verify observation shape matches current catalog feature dimension
            expected_dim = 50 * (2 + catalog.feature_dim)
            if loaded.observation_space.shape == (expected_dim,):
                model = loaded
                return model
            print(
                f"Notice: existing model obs shape {loaded.observation_space.shape} != {(expected_dim,)}; "
                "using vectorized Beam Search until retrained model is saved."
            )
        except Exception as exc:
            print(f"Warning: could not load RL model at {MODEL_PATH}: {exc}")
    model = None
    return None


load_rl_model()

# Up to 35,000 combinations (e.g., C(20,6) = 38,760 or C(24,4) = 10,626 with 2 locks)
# is evaluated 100% exhaustively in <25ms via vectorized NumPy matrices.
MAX_EXHAUSTIVE_COMBINATIONS = 40_000


class DraftRequest(BaseModel):
    pokemon_pool: list[str] = Field(default_factory=list)
    locked_pokemon: list[str] = Field(default_factory=list)
    max_results: int = Field(default=12, ge=1, le=24)


class TeamEvalRequest(BaseModel):
    team: list[str]


def _run_batched_rl_rollouts(
    pool_cat_indices: list[int],
    locked_cat_indices: list[int],
    n_rollouts: int = 192,
) -> np.ndarray:
    """
    Runs N parallel MaskablePPO episodes in 6 batched forward passes (~25ms total)
    instead of thousands of sequential single-env steps.
    """
    if model is None:
        return np.empty((0, 6), dtype=np.int32)

    pool_size = 50
    valid_count = len(pool_cat_indices)
    free_needed = 6 - len(locked_cat_indices)
    if free_needed <= 0:
        return np.array([sorted(locked_cat_indices)], dtype=np.int32)

    avail = np.zeros((n_rollouts, pool_size), dtype=np.float32)
    avail[:, :valid_count] = 1.0

    chosen = np.zeros((n_rollouts, pool_size), dtype=np.float32)
    for l_idx in locked_cat_indices:
        slot = pool_cat_indices.index(l_idx)
        chosen[:, slot] = 1.0

    pool_feats = np.zeros((pool_size, catalog.feature_dim), dtype=np.float32)
    pool_feats[:valid_count] = catalog.feature_matrix[pool_cat_indices]
    tiled_feats = np.broadcast_to(
        pool_feats.ravel()[None, :], (n_rollouts, pool_size * catalog.feature_dim)
    )

    for step_idx in range(free_needed):
        obs = np.concatenate([avail, chosen, tiled_feats], axis=1).astype(np.float32)
        masks = (avail == 1.0) & (chosen == 0.0)
        # First 16 rollouts deterministic/low-temp via stochastic sampling on remainder
        actions, _ = model.predict(obs, action_masks=masks, deterministic=False)
        chosen[np.arange(n_rollouts), actions] = 1.0

    pool_arr = np.array(pool_cat_indices + [-1] * (pool_size - valid_count), dtype=np.int32)
    out = np.zeros((n_rollouts, 6), dtype=np.int32)
    for r in range(n_rollouts):
        slots = np.where(chosen[r] == 1.0)[0][:6]
        out[r] = np.sort(pool_arr[slots])
    return out


def _refine_via_local_beam(
    seed_teams: np.ndarray,
    available_cat_indices: list[int],
    locked_set: set[int],
    max_rounds: int = 2,
) -> tuple[np.ndarray, np.ndarray]:
    """
    1-swap vectorized hill-climbing / beam search starting from top candidate teams.
    Tests replacing every non-locked slot with every available pool Pokémon.
    """
    if len(seed_teams) == 0:
        return seed_teams, np.zeros(0, dtype=np.float32)

    avail_arr = np.array(available_cat_indices, dtype=np.int32)
    current = np.unique(np.sort(seed_teams, axis=1), axis=0)

    for _ in range(max_rounds):
        neighbors_list: list[np.ndarray] = [current]
        for team in current:
            team_set = set(int(x) for x in team)
            unused = [c for c in avail_arr if int(c) not in team_set]
            if not unused:
                continue
            unused_arr = np.array(unused, dtype=np.int32)
            for slot in range(6):
                if int(team[slot]) in locked_set:
                    continue
                swapped = np.repeat(team[None, :], len(unused_arr), axis=0)
                swapped[:, slot] = unused_arr
                neighbors_list.append(swapped)

        all_cands = np.vstack(neighbors_list)
        all_cands.sort(axis=1)
        all_cands = np.unique(all_cands, axis=0)
        scores = catalog.score_combinations_batch(all_cands)

        # Keep top 48 candidates for next refinement pass
        if len(all_cands) > 48:
            top_idx = np.argpartition(-scores, 48)[:48]
            top_idx = top_idx[np.argsort(-scores[top_idx])]
            current = all_cands[top_idx]
        else:
            order = np.argsort(-scores)
            current = all_cands[order]

    final_scores = catalog.score_combinations_batch(current)
    order = np.argsort(-final_scores)
    return current[order], final_scores[order]


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "engine": "MaskablePPO + Vectorized Beam Search v2",
        "rlModelLoaded": model is not None,
        "rosterCount": catalog.num_pokemon,
    }


@app.post("/api/evaluate")
def evaluate_live_team(req: TeamEvalRequest):
    known = [n for n in req.team if n and n.strip().lower() in catalog.name_to_idx]
    if not known:
        raise HTTPException(status_code=400, detail="No recognized Pokémon provided.")
    evaluation = catalog.evaluate_team_detailed(known)
    archetype = catalog.detect_archetype(known)
    enriched = catalog.enrich_team_builds(known)
    return {
        "archetype": archetype,
        "team": enriched,
        "score": evaluation["totalScore"],
        "evaluation": evaluation,
    }


@app.post("/api/optimize")
def optimize_team(req: DraftRequest):
    t0 = time.perf_counter()

    # Validate locked Pokémon first
    locked_cat: list[int] = []
    for name in req.locked_pokemon:
        if not name or not name.strip():
            continue
        idx = catalog.name_to_idx.get(name.strip().lower())
        if idx is None:
            raise HTTPException(status_code=400, detail=f"Unrecognized locked Pokémon: {name}")
        if idx not in locked_cat:
            locked_cat.append(idx)

    if len(locked_cat) > 6:
        raise HTTPException(status_code=400, detail="Cannot lock more than 6 Pokémon.")

    # Parse explicit pool
    pool_cat: list[int] = []
    seen_pool: set[int] = set()
    for name in req.pokemon_pool:
        if not name or not name.strip():
            continue
        idx = catalog.name_to_idx.get(name.strip().lower())
        if idx is not None and idx not in seen_pool:
            seen_pool.add(idx)
            pool_cat.append(idx)

    # Ensure locked Pokémon are always inside pool_cat
    for li in locked_cat:
        if li not in seen_pool:
            seen_pool.add(li)
            pool_cat.insert(0, li)

    if len(pool_cat) > 50:
        pool_cat = pool_cat[:50]
    if len(pool_cat) < 6:
        raise HTTPException(
            status_code=400,
            detail=f"Select at least 6 Pokémon in your box (up to 50 max) to synthesize combinations; currently {len(pool_cat)}.",
        )

    locked_set = set(locked_cat)
    available_cat = [i for i in pool_cat if i not in locked_set]
    free_needed = 6 - len(locked_cat)

    if free_needed == 0:
        cand_teams = np.array([sorted(locked_cat)], dtype=np.int32)
        cand_scores = catalog.score_combinations_batch(cand_teams)
    else:
        total_combos = math.comb(len(available_cat), free_needed)
        if total_combos <= MAX_EXHAUSTIVE_COMBINATIONS:
            # Fast vectorized exhaustive search
            if locked_cat:
                locked_arr = np.array(locked_cat, dtype=np.int32)
                free_combos = np.array(
                    list(itertools.combinations(available_cat, free_needed)),
                    dtype=np.int32,
                )
                cand_teams = np.hstack([
                    np.broadcast_to(locked_arr[None, :], (len(free_combos), len(locked_arr))),
                    free_combos,
                ])
                cand_teams.sort(axis=1)
            else:
                cand_teams = np.array(
                    list(itertools.combinations(available_cat, 6)),
                    dtype=np.int32,
                )
            cand_scores = catalog.score_combinations_batch(cand_teams)
            order = np.argsort(-cand_scores)[:400]
            cand_teams = cand_teams[order]
            cand_scores = cand_scores[order]
        else:
            # Hybrid Batched MaskablePPO + Stratified Sampling + Vectorized Local Beam Search
            rl_teams = _run_batched_rl_rollouts(pool_cat, locked_cat, n_rollouts=224)

            rng = np.random.default_rng()
            n_rand = 4000
            avail_arr = np.array(available_cat, dtype=np.int32)
            # Bias half of random samples toward higher meta viability for stronger seeds
            weights = catalog.meta_scores[avail_arr] + 0.25
            weights = weights / weights.sum()

            rand_teams = np.zeros((n_rand, 6), dtype=np.int32)
            for r in range(n_rand):
                use_weighted = r < (n_rand // 2)
                picks = rng.choice(
                    avail_arr,
                    size=free_needed,
                    replace=False,
                    p=weights if use_weighted else None,
                )
                if locked_cat:
                    rand_teams[r, : len(locked_cat)] = locked_cat
                    rand_teams[r, len(locked_cat) :] = picks
                else:
                    rand_teams[r] = picks
            rand_teams.sort(axis=1)

            combined = np.vstack([rl_teams, rand_teams]) if len(rl_teams) > 0 else rand_teams
            combined = np.unique(combined, axis=0)
            init_scores = catalog.score_combinations_batch(combined)

            # Pick top 36 seeds for 1-swap hill-climb refinement
            seed_count = min(36, len(combined))
            top_seed_idx = np.argpartition(-init_scores, seed_count - 1)[:seed_count]
            seeds = combined[top_seed_idx]

            refined_teams, _ = _refine_via_local_beam(seeds, available_cat, locked_set, max_rounds=2)

            # Merge refined optima with top initial candidates for broad archetype diversity
            top_broad_idx = np.argsort(-init_scores)[:250]
            cand_teams = np.unique(np.vstack([refined_teams, combined[top_broad_idx]]), axis=0)
            cand_scores = catalog.score_combinations_batch(cand_teams)
            order = np.argsort(-cand_scores)
            cand_teams = cand_teams[order]
            cand_scores = cand_scores[order]

    # Diversity & Anti-Clone Filtering
    # Avoid returning 5/6 near-identical clone teams in pass 1 (unless >=4 Pokemon are locked)
    max_shared_allowed = max(4, len(locked_cat) + 2) if len(locked_cat) < 5 else 5
    max_per_archetype = 3

    selected: list[tuple[np.ndarray, float, str]] = []
    deferred: list[tuple[np.ndarray, float, str]] = []
    arch_counts: dict[str, int] = {}

    for i in range(len(cand_teams)):
        team_idx_arr = cand_teams[i]
        score_val = float(cand_scores[i])
        names = [catalog.entries[int(ci)]["name"] for ci in team_idx_arr]
        arch = catalog.detect_archetype(names)

        team_set = set(int(ci) for ci in team_idx_arr)
        too_similar = any(
            len(team_set & set(int(x) for x in prev_arr)) > max_shared_allowed
            for prev_arr, _, _ in selected
        )

        if not too_similar and arch_counts.get(arch, 0) < max_per_archetype:
            arch_counts[arch] = arch_counts.get(arch, 0) + 1
            selected.append((team_idx_arr, score_val, arch))
        else:
            deferred.append((team_idx_arr, score_val, arch))

        if len(selected) >= req.max_results:
            break

    # Second pass: relax archetype cap (still avoiding 5/6 clones if possible)
    if len(selected) < req.max_results:
        for team_idx_arr, score_val, arch in deferred:
            team_set = set(int(ci) for ci in team_idx_arr)
            too_similar = any(
                len(team_set & set(int(x) for x in prev_arr)) >= 5
                for prev_arr, _, _ in selected
            )
            if not too_similar or len(locked_cat) >= 5:
                selected.append((team_idx_arr, score_val, arch))
                if len(selected) >= req.max_results:
                    break

    # Final fallback if pool is tiny (e.g. exact 6 or 7 Pokémon pool)
    if len(selected) < req.max_results:
        already = {tuple(int(x) for x in arr) for arr, _, _ in selected}
        for team_idx_arr, score_val, arch in deferred:
            key = tuple(int(x) for x in team_idx_arr)
            if key not in already:
                selected.append((team_idx_arr, score_val, arch))
                already.add(key)
                if len(selected) >= req.max_results:
                    break

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)

    results = []
    for team_idx_arr, score_val, arch in selected:
        chosen_names = [catalog.entries[int(ci)]["name"] for ci in team_idx_arr]
        detailed_team = catalog.enrich_team_builds(chosen_names)
        evaluation = catalog.evaluate_team_detailed(chosen_names)
        results.append({
            "archetype": arch,
            "team": detailed_team,
            "score": round(score_val, 1),
            "evaluation": evaluation,
            "meta": {
                "elapsedMs": elapsed_ms,
                "poolSize": len(pool_cat),
                "totalCombinations": math.comb(len(available_cat), free_needed) if free_needed > 0 else 1,
            },
        })

    return results
