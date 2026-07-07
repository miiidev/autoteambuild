import itertools
import math
import random
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from sb3_contrib.common.maskable.utils import get_action_masks
import numpy as np
from env import PokemonTeambuildingEnv

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Updated to target the top performing evaluated architecture path
model = MaskablePPO.load("best_model/best_model.zip")

class DraftRequest(BaseModel):
    pokemon_pool: list[str]
    # Pokemon the user wants guaranteed a spot on every suggested team.
    # Must be a subset of pokemon_pool, max 6 (a full team).
    locked_pokemon: list[str] = []

def mask_fn(env: PokemonTeambuildingEnv):
    return env.get_action_mask()

_INVALID_ITEM_TOKENS = {"", "unknown item", "nothing"}

def _is_invalid_item(item) -> bool:
    if not isinstance(item, str):
        return True
    return item.strip().lower() in _INVALID_ITEM_TOKENS

_PLACEHOLDER_BUILD_ITEMS = {"leftovers", "unknown item"}

def _has_only_placeholder_build(builds: dict) -> bool:
    if not builds:
        return True
    first_key = next(iter(builds))
    first_item = (builds[first_key].get("item") or "").strip().lower()
    return first_item in _PLACEHOLDER_BUILD_ITEMS

def detect_team_archetype(chosen_names: list[str], pokemon_map: dict) -> str:
    rain_set, sun_set, sand_set, snow_set, tr_set, tw_set = 0, 0, 0, 0, 0, 0
    rain_abuse, sun_abuse, tr_abuse = 0, 0, 0
    
    for name in chosen_names:
        p_data = pokemon_map.get(name.lower(), {})
        roles = p_data.get("roles", {})
        
        if roles.get("rain_setter", 0) > 0: rain_set += 1
        if roles.get("sun_setter", 0) > 0: sun_set += 1
        if roles.get("sand_setter", 0) > 0: sand_set += 1
        if roles.get("snow_setter", 0) > 0: snow_set += 1
        if roles.get("trick_room_setter", 0) > 0: tr_set += 1
        if roles.get("tailwind_setter", 0) > 0: tw_set += 1
        
        if roles.get("rain_abuser", 0) > 0: rain_abuse += 1
        if roles.get("sun_abuser", 0) > 0: sun_abuse += 1
        if roles.get("trick_room_abuser", 0) > 0: tr_abuse += 1

    if rain_set > 0 and rain_abuse > 0:
        return "Rain Offense Core"
    if sun_set > 0 and sun_abuse > 0:
        return "Sun Hyper Offense Core"
    if sand_set > 0:
        return "Sand Offense Core"
    if snow_set > 0:
        return "Snow Offense Core"
    if tr_set > 0 or tr_abuse >= 2:
        return "Trick Room Core"
    if tw_set > 0:
        return "Tailwind Speed Control"
        
    archetype_tallies = {}
    for name in chosen_names:
        p_data = pokemon_map.get(name.lower(), {})
        for arch in p_data.get("archetypes", []):
            if arch != "offmeta":
                archetype_tallies[arch] = archetype_tallies.get(arch, 0) + 1
                
    if archetype_tallies:
        dominant_archetype = max(archetype_tallies, key=archetype_tallies.get)
        if archetype_tallies[dominant_archetype] >= 2:
            return f"{dominant_archetype.title()} Core Synergy"
            
    return "Balanced Goodstuff Core"

def enrich_team_builds(chosen_names: list[str], pokemon_map: dict) -> list[dict]:
    used_items = set()
    enriched_team = []
    
    for name in chosen_names:
        p_data = pokemon_map.get(name.lower(), {})
        display_name = p_data.get("name", name.title())
        types = p_data.get("types", ["Normal"])
        
        base_stats = p_data.get("baseStats", {})
        if not base_stats and p_data.get("availableForms"):
            first_form_stats = p_data["availableForms"][0].get("stats", {})
            base_stats = {
                "hp": first_form_stats.get("hp", 80),
                "attack": first_form_stats.get("atk", 80),
                "defense": first_form_stats.get("def", 80),
                "sp_attack": first_form_stats.get("spa", 80),
                "sp_defense": first_form_stats.get("spd", 80),
                "speed": first_form_stats.get("spe", 80),
            }
            
        stats_list = [
            {"name": "hp", "base_stat": base_stats.get("hp", 80)},
            {"name": "attack", "base_stat": base_stats.get("attack", 80)},
            {"name": "defense", "base_stat": base_stats.get("defense", 80)},
            {"name": "special-attack", "base_stat": base_stats.get("sp_attack", 80)},
            {"name": "special-defense", "base_stat": base_stats.get("sp_defense", 80)},
            {"name": "speed", "base_stat": base_stats.get("speed", 80)},
        ]
        
        builds = p_data.get("builds", {}) or {}
        requires_item = p_data.get("requires_item")
        build_name = "offmeta"
        active_build = None
        is_auto_generated = True
        
        if builds and not _has_only_placeholder_build(builds):
            build_name = list(builds.keys())[0]
            active_build = builds[build_name]
            is_auto_generated = False

        moves = []
        if active_build and "moves" in active_build:
            moves = list(active_build["moves"])
        else:
            usage_moves = p_data.get("usageData", {}).get("moves", [])
            if isinstance(usage_moves, list):
                for m in usage_moves:
                    m_str = m if isinstance(m, str) else m.get("name")
                    if m_str and m_str not in moves:
                        moves.append(m_str)
            elif isinstance(usage_moves, dict):
                moves = list(usage_moves.keys())
            moves = moves[:4]
            
            if len(moves) < 4:
                fb_atk = base_stats.get("attack", 80)
                fb_spa = base_stats.get("sp_attack", 80)
                if fb_atk > fb_spa and fb_atk > 90:
                    fallback_moves = ["Protect", "Close Combat", "Iron Head", "Facade"]
                elif fb_spa > fb_atk and fb_spa > 90:
                    fallback_moves = ["Hyper Voice", "Thunderbolt", "Earth Power", "Shadow Ball"]
                else:
                    fallback_moves = ["Protect", "Substitute", "Toxic", "Helping Hand"]
                for m in fallback_moves:
                    if len(moves) >= 4:
                        break
                    if m not in moves:
                        moves.append(m)
            moves = moves[:4]

        ability = "Unknown Ability"
        if active_build and "ability" in active_build:
            ability = active_build["ability"]
        else:
            usage_abilities = p_data.get("usageData", {}).get("abilities", [])
            if usage_abilities:
                ability = usage_abilities[0] if isinstance(usage_abilities[0], str) else usage_abilities[0].get("name", "Unknown Ability")

        nature = "Hardy"
        evs = "32 HP / 4 Def / 32 Spe"
        if active_build:
            nature = active_build.get("nature", "Hardy")
            evs = active_build.get("evs", "32 HP / 4 Def / 32 Spe")
        else:
            atk = base_stats.get("attack", 80)
            spa = base_stats.get("sp_attack", 80)
            spe = base_stats.get("speed", 80)
            if atk > spa and atk > 90:
                nature = "Jolly" if spe > 90 else "Adamant"
                evs = "4 HP / 32 Atk / 32 Spe"
            elif spa > atk and spa > 90:
                nature = "Timid" if spe > 90 else "Modest"
                evs = "4 HP / 32 SpA / 32 Spe"
            else:
                nature = "Bold"
                evs = "32 HP / 128 Def / 128 SpD"

        if requires_item:
            item = requires_item
            used_items.add(requires_item.lower())
        else:
            item_candidates = []
            if active_build and "item" in active_build:
                item_candidates.append(active_build["item"])
            usage_items = p_data.get("usageData", {}).get("items", [])
            if isinstance(usage_items, list):
                for i_obj in usage_items:
                    i_str = i_obj if isinstance(i_obj, str) else i_obj.get("name")
                    if i_str: item_candidates.append(i_str)
            elif isinstance(usage_items, dict):
                item_candidates.extend(list(usage_items.keys()))

            item_candidates.extend(["Sitrus Berry", "Life Orb", "Focus Sash", "Choice Specs", "Assault Vest", "Leftovers", "Clear Amulet"])
            
            item = "Leftovers"
            for candidate in item_candidates:
                if _is_invalid_item(candidate):
                    continue
                if candidate.lower() not in used_items:
                    item = candidate
                    used_items.add(candidate.lower())
                    break
            else:
                used_items.add(item.lower())

        enriched_team.append({
            "name": display_name,
            "build": {
                "ability": ability,
                "item": item,
                "nature": nature,
                "evs": evs,
                "moves": moves
            },
            "buildName": build_name,
            "types": types,
            "isAutoGenerated": is_auto_generated,
            "stats": stats_list
        })
        
    return enriched_team

def evaluate_team_structural(chosen_names: list[str], pokemon_map: dict) -> dict:
    """
    Ported from teamEvaluator.ts's evaluateTeam(): a structural, type-only
    score (base + type diversity - stacking penalty), reported separately
    from the weather/speed-control/priority/named-pair synergy bonuses that
    are folded into the RL agent's combined heuristic reward. The frontend
    derives its displayed "synergy score" as (total score - this score), so
    this needs to isolate just the type-coverage piece, matching the TS
    constants exactly.
    """
    BASE_SCORE = 100
    POINTS_PER_UNIQUE_TYPE = 10
    TYPE_STACK_THRESHOLD = 3
    TYPE_STACK_PENALTY = 150

    unique_types = set()
    type_counts = {}
    breakdown = [f"Base Score: {BASE_SCORE}"]

    for name in chosen_names:
        p_data = pokemon_map.get(name.lower(), {}) if name else {}
        for t in p_data.get("types", ["Normal"]):
            t_low = t.lower()
            unique_types.add(t_low)
            type_counts[t_low] = type_counts.get(t_low, 0) + 1

    score = BASE_SCORE
    type_bonus = len(unique_types) * POINTS_PER_UNIQUE_TYPE
    score += type_bonus
    breakdown.append(f"+{type_bonus} Synergy: Diverse Type Coverage ({len(unique_types)} types)")

    for t, count in type_counts.items():
        if count >= TYPE_STACK_THRESHOLD:
            score -= TYPE_STACK_PENALTY
            breakdown.append(f"-{TYPE_STACK_PENALTY} Penalty: Excessive {t.title()}-Type Stacking ({count})")

    return {
        "score": score,
        "uniqueTypes": sorted(unique_types),
        "breakdown": breakdown,
    }

# Above this many candidate combinations, brute-forcing every possible team
# becomes too slow for a single request (e.g. a near-full 50-mon box with no
# locks is C(50,6) ~= 15.9M). Below the cap we enumerate every legal team
# outright; above it we fall back to a large guided/random search using the
# trained agent so we still surface as many distinct teams as practical.
MAX_EXHAUSTIVE_COMBINATIONS = 10
# How many episodes to sample in the fallback (non-exhaustive) path. Bumped
# way up from the old flat "15" so a large box still returns a broad spread
# of distinct teams rather than just 2-3.
FALLBACK_SAMPLE_EPISODES = 1500

def compute_heuristic_score(chosen_names: list[str], pokemon_map: dict) -> float:
    """
    Standalone port of PokemonTeambuildingEnv.calculate_heuristic_reward()
    that works directly off a list of names instead of live env state. This
    lets us score arbitrary candidate teams (e.g. every combination in an
    exhaustive search) without stepping an environment/model at all, since
    the reward is a pure function of team composition.
    """
    team_pokemon = []
    team_names_set = set()

    for name in chosen_names:
        team_names_set.add(name)
        p_data = pokemon_map.get(name.lower())
        if p_data:
            team_pokemon.append(p_data)

    BASE_SCORE = 100
    POINTS_PER_UNIQUE_TYPE = 10
    TYPE_STACK_THRESHOLD = 3
    TYPE_STACK_PENALTY = 150

    unique_types = set()
    type_counts = {}

    for p in team_pokemon:
        for t in p.get("types", ["Normal"]):
            t_low = t.lower()
            unique_types.add(t_low)
            type_counts[t_low] = type_counts.get(t_low, 0) + 1

    score = BASE_SCORE
    score += len(unique_types) * POINTS_PER_UNIQUE_TYPE

    for t_count in type_counts.values():
        if t_count >= TYPE_STACK_THRESHOLD:
            score -= TYPE_STACK_PENALTY

    weather_setters = 0
    speed_control_setters = 0
    has_priority = False

    for p in team_pokemon:
        roles = p.get("roles", {})
        if roles.get("rain_setter", 0) > 0 or roles.get("sun_setter", 0) > 0 or roles.get("snow_setter", 0) > 0 or roles.get("sand_setter", 0) > 0:
            weather_setters += 1
        if roles.get("tailwind_setter", 0) > 0 or roles.get("trick_room_setter", 0) > 0:
            speed_control_setters += 1
        if roles.get("fake_out", 0) > 0:
            has_priority = True

    if weather_setters > 1: score -= 300
    if speed_control_setters >= 2: score += 100
    elif speed_control_setters == 0: score -= 150
    if not has_priority: score -= 75

    named_pairs = [{"sneasler", "kingambit"}, {"mega floette", "whimsicott"}]
    for pair in named_pairs:
        if pair.issubset(team_names_set):
            score += 150

    return float(score)

@app.post("/api/optimize")
def optimize_team(req: DraftRequest):
    try:
        raw_env = PokemonTeambuildingEnv(
            pool_names=req.pokemon_pool, locked_names=req.locked_pokemon
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    env = ActionMasker(raw_env, mask_fn)
    obs, info = env.reset()

    # Every slot not already filled by a lock is fair game for enumeration.
    locked_indices = set(int(i) for i in np.where(raw_env.chosen_team == 1)[0])
    available_indices = [
        i for i, name in enumerate(raw_env.pool_names)
        if name is not None and i not in locked_indices
    ]
    free_slots_needed = 6 - raw_env.current_team_size

    unique_candidates = {}

    if free_slots_needed <= 0:
        # Fully locked team - only one possible roster.
        indices = sorted(locked_indices)
        names = [raw_env.pool_names[i] for i in indices]
        score = compute_heuristic_score(names, raw_env.pokemon_map)
        unique_candidates[tuple(indices)] = {"indices": indices, "score": score}
    else:
        total_combinations = math.comb(len(available_indices), free_slots_needed)

        if total_combinations <= MAX_EXHAUSTIVE_COMBINATIONS:
            # Small enough box - just build and score every single team that
            # can possibly be drafted from it. This is genuinely "all teams",
            # not a sample, so no agent inference is needed here at all.
            for combo in itertools.combinations(available_indices, free_slots_needed):
                indices = sorted(locked_indices | set(combo))
                names = [raw_env.pool_names[i] for i in indices]
                score = compute_heuristic_score(names, raw_env.pokemon_map)
                unique_candidates[tuple(indices)] = {"indices": indices, "score": score}
        else:
            # Box is too large to brute-force in a single request - fall
            # back to a much larger guided search using the trained agent
            # (plus some pure-random combos for extra coverage) so we still
            # surface a wide variety of distinct, high-quality teams.
            for _ in range(FALLBACK_SAMPLE_EPISODES):
                obs, info = env.reset()
                final_reward = 0.0
                terminated = False
                while not terminated:
                    action_masks = get_action_masks(env)
                    action, _states = model.predict(obs, action_masks=action_masks, deterministic=False)
                    obs, reward, terminated, truncated, info = env.step(action)
                    if terminated:
                        final_reward = reward

                selected_indices = sorted(int(i) for i in np.where(raw_env.chosen_team == 1)[0])
                unique_candidates[tuple(selected_indices)] = {
                    "indices": selected_indices, "score": final_reward
                }

            # Supplement with plain random combinations (scored directly,
            # no model needed) to widen coverage beyond what the policy
            # tends to converge on.
            for _ in range(FALLBACK_SAMPLE_EPISODES):
                combo = random.sample(available_indices, free_slots_needed)
                indices = sorted(locked_indices | set(combo))
                key = tuple(indices)
                if key in unique_candidates:
                    continue
                names = [raw_env.pool_names[i] for i in indices]
                score = compute_heuristic_score(names, raw_env.pokemon_map)
                unique_candidates[key] = {"indices": indices, "score": score}

    sorted_teams = sorted(unique_candidates.values(), key=lambda x: x["score"], reverse=True)

    # ---------------------------------------------------------
    # DIVERSITY FILTERING & OUTPUT LIMITING
    # ---------------------------------------------------------
    MAX_TEAM_SUGGESTIONS = 15
    MAX_PER_ARCHETYPE = 3  # Caps any archetype (e.g. Trick Room) to a max of 3 slots

    diverse_selections = []
    archetype_counts = {}
    deferred_selections = []

    # First pass: Filter teams while enforcing a strict per-archetype cap
    for selection in sorted_teams:
        chosen_pokemon = [raw_env.pool_names[i] for i in selection["indices"]]
        archetype_label = detect_team_archetype(chosen_pokemon, raw_env.pokemon_map)
        selection["archetype_label"] = archetype_label
        
        if archetype_counts.get(archetype_label, 0) < MAX_PER_ARCHETYPE:
            archetype_counts[archetype_label] = archetype_counts.get(archetype_label, 0) + 1
            diverse_selections.append(selection)
        else:
            # Save extra compositions just in case we can't find enough unique archetypes
            deferred_selections.append(selection)

        if len(diverse_selections) >= MAX_TEAM_SUGGESTIONS:
            break

    # Second pass: If the pool didn't have enough archetypes to reach 15,
    # fill remaining slots with the next highest-scoring deferred options.
    if len(diverse_selections) < MAX_TEAM_SUGGESTIONS:
        needed_slots = MAX_TEAM_SUGGESTIONS - len(diverse_selections)
        diverse_selections.extend(deferred_selections[:needed_slots])

    # ---------------------------------------------------------
    # ENRICHMENT & FINALIZATION
    # ---------------------------------------------------------
    results = []
    for selection in diverse_selections:
        chosen_pokemon = [raw_env.pool_names[i] for i in selection["indices"]]
        detailed_team = enrich_team_builds(chosen_pokemon, raw_env.pokemon_map)
        
        # Structural type-coverage breakdown, separate from synergy bonuses -
        # the frontend uses this for the defensive core type count and to
        # back out a synergy-only score (strategy.score - evaluation.score)
        evaluation = evaluate_team_structural(chosen_pokemon, raw_env.pokemon_map)
        
        results.append({
            "archetype": selection["archetype_label"],
            "team": detailed_team,
            "score": float(selection["score"]),
            "evaluation": evaluation
        })
        
    return results