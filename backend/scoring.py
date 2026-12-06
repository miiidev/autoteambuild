"""
VGC / Pokémon Champions Doubles scoring, metadata catalog, Mega/item legality,
and fast vectorized NumPy evaluation shared across RL training (env.py) and
the FastAPI optimization engine (server.py).
"""

from __future__ import annotations

import json
import math
import os
import re
from typing import Any

import numpy as np

ALL_TYPES = [
    "normal", "fire", "water", "electric", "grass", "ice",
    "fighting", "poison", "ground", "flying", "psychic", "bug",
    "rock", "ghost", "dragon", "dark", "steel", "fairy",
]
TYPE_TO_IDX = {t: i for i, t in enumerate(ALL_TYPES)}

ALL_ROLES = [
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
]
ROLE_TO_IDX = {r: i for i, r in enumerate(ALL_ROLES)}

# Attacker -> Defender effectiveness matrix (18 x 18)
_CHART_RAW: dict[str, dict[str, list[str]]] = {
    "normal": {"nv": ["rock", "steel"], "ne": ["ghost"]},
    "fire": {"se": ["grass", "ice", "bug", "steel"], "nv": ["fire", "water", "rock", "dragon"]},
    "water": {"se": ["fire", "ground", "rock"], "nv": ["water", "grass", "dragon"]},
    "electric": {"se": ["water", "flying"], "nv": ["electric", "grass", "dragon"], "ne": ["ground"]},
    "grass": {"se": ["water", "ground", "rock"], "nv": ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"]},
    "ice": {"se": ["grass", "ground", "flying", "dragon"], "nv": ["fire", "water", "ice", "steel"]},
    "fighting": {"se": ["normal", "ice", "rock", "dark", "steel"], "nv": ["poison", "flying", "psychic", "bug", "fairy"], "ne": ["ghost"]},
    "poison": {"se": ["grass", "fairy"], "nv": ["poison", "ground", "rock", "ghost"], "ne": ["steel"]},
    "ground": {"se": ["fire", "electric", "poison", "rock", "steel"], "nv": ["grass", "bug"], "ne": ["flying"]},
    "flying": {"se": ["grass", "fighting", "bug"], "nv": ["electric", "rock", "steel"]},
    "psychic": {"se": ["fighting", "poison"], "nv": ["psychic", "steel"], "ne": ["dark"]},
    "bug": {"se": ["grass", "psychic", "dark"], "nv": ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"]},
    "rock": {"se": ["fire", "ice", "flying", "bug"], "nv": ["fighting", "ground", "steel"]},
    "ghost": {"se": ["psychic", "ghost"], "nv": ["dark"], "ne": ["normal"]},
    "dragon": {"se": ["dragon"], "nv": ["steel"], "ne": ["fairy"]},
    "dark": {"se": ["psychic", "ghost"], "nv": ["fighting", "dark", "fairy"]},
    "steel": {"se": ["ice", "rock", "fairy"], "nv": ["fire", "water", "electric", "steel"]},
    "fairy": {"se": ["fighting", "dragon", "dark"], "nv": ["fire", "poison", "steel"]},
}

TYPE_MATRIX = np.ones((18, 18), dtype=np.float32)
for _atk, _rel in _CHART_RAW.items():
    _ai = TYPE_TO_IDX[_atk]
    for _def in _rel.get("se", []):
        TYPE_MATRIX[_ai, TYPE_TO_IDX[_def]] = 2.0
    for _def in _rel.get("nv", []):
        TYPE_MATRIX[_ai, TYPE_TO_IDX[_def]] = 0.5
    for _def in _rel.get("ne", []):
        TYPE_MATRIX[_ai, TYPE_TO_IDX[_def]] = 0.0

_NON_MEGA_ITE_ITEMS = {"eviolite", "white herb", "float stone", "light clay"}
_INVALID_ITEM_TOKENS = {"", "unknown item", "nothing", "none", "no item"}
_PROTECT_MOVES = {
    "protect", "detect", "spiky shield", "king's shield", "kings shield",
    "baneful bunker", "obstruct", "silk trap", "burning bulwark",
}
_PIVOT_MOVES = {"parting shot", "u-turn", "volt switch", "flip turn", "teleport", "chilly reception", "shed tail"}
_SPEED_SPREAD_MOVES = {"icy wind", "electroweb", "bulldoze"}
_REDIRECT_MOVES = {"follow me", "rage powder"}

_IMMUNITY_ABILITIES: dict[str, str] = {
    "levitate": "ground",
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
}


def is_mega_stone(item_name: str | None) -> bool:
    if not item_name or not isinstance(item_name, str):
        return False
    clean = item_name.strip().lower()
    if clean in _NON_MEGA_ITE_ITEMS:
        return False
    if "charizardite" in clean or "mewtwonite" in clean or "raichunite" in clean:
        return True
    return clean.endswith("ite") and len(clean) >= 6


def parse_pct(val: Any) -> float:
    if isinstance(val, (int, float)):
        return float(val)
    if not isinstance(val, str):
        return 0.0
    m = re.search(r"[-+]?\d*\.?\d+", val)
    return float(m.group(0)) if m else 0.0


def resolve_mega_form(raw_entry: dict[str, Any], item_name: str | None) -> dict[str, Any] | None:
    if not is_mega_stone(item_name):
        return None
    forms = raw_entry.get("availableForms") or []
    mega_forms = [f for f in forms if str(f.get("formName", "")).lower().startswith("mega ")]
    if not mega_forms:
        return None
    item_low = (item_name or "").strip().lower()
    if item_low.endswith(" x"):
        for f in mega_forms:
            if f["formName"].lower().endswith(" x"):
                return f
    if item_low.endswith(" y"):
        for f in mega_forms:
            if f["formName"].lower().endswith(" y"):
                return f
    return mega_forms[0]


class PokemonCatalog:
    """Pre-indexed Pokémon VGC/Champions catalog + vectorized team scorer."""

    def __init__(self, json_path: str = "./data/pokemon.json"):
        this_dir = os.path.dirname(os.path.abspath(__file__))
        candidate_paths = [
            json_path,
            os.path.join(this_dir, json_path),
            os.path.join(this_dir, "data", "pokemon.json"),
            os.path.join(this_dir, "..", "backend", "data", "pokemon.json"),
        ]
        resolved = next((p for p in candidate_paths if os.path.exists(p)), None)
        if resolved is None:
            raise FileNotFoundError(f"Could not find pokemon.json from {candidate_paths}")

        with open(resolved, "r", encoding="utf-8") as f:
            raw_list: list[dict[str, Any]] = json.load(f)

        self.entries: list[dict[str, Any]] = []
        self.name_to_idx: dict[str, int] = {}
        self.pokemon_map: dict[str, dict[str, Any]] = {}

        # First pass: normalize entries
        for idx, raw in enumerate(raw_list):
            name = raw["name"]
            name_low = name.lower()
            usage = raw.get("usageData") or {}

            items_usage = usage.get("items") or []
            top_item = items_usage[0]["name"] if items_usage else "Sitrus Berry"
            top_item_pct = parse_pct(items_usage[0].get("usage", "0")) if items_usage else 0.0
            primary_mega_form = resolve_mega_form(raw, top_item) if top_item_pct >= 25.0 else None
            mega_rely = is_mega_stone(top_item) and top_item_pct >= 45.0

            # Effective types & Lv.50 stats (accounting for dominant Mega form if >= 45% usage)
            raw_types = raw.get("types") or ["Normal"]
            if primary_mega_form and mega_rely and primary_mega_form.get("types"):
                eff_types = [t.strip() for t in str(primary_mega_form["types"]).split("/") if t.strip()]
            else:
                eff_types = list(raw_types)

            bs = raw.get("baseStats") or {}
            lv50_stats = {
                "hp": int(bs.get("hp", 155)),
                "attack": int(bs.get("attack", 100)),
                "defense": int(bs.get("defense", 100)),
                "sp_attack": int(bs.get("sp_attack", 100)),
                "sp_defense": int(bs.get("sp_defense", 100)),
                "speed": int(bs.get("speed", 100)),
            }
            if primary_mega_form and mega_rely and primary_mega_form.get("stats"):
                ms = primary_mega_form["stats"]
                eff_stats = {
                    "hp": int(ms.get("hp", lv50_stats["hp"])),
                    "attack": int(ms.get("atk", lv50_stats["attack"])),
                    "defense": int(ms.get("def", lv50_stats["defense"])),
                    "sp_attack": int(ms.get("spa", lv50_stats["sp_attack"])),
                    "sp_defense": int(ms.get("spd", lv50_stats["sp_defense"])),
                    "speed": int(ms.get("spe", lv50_stats["speed"])),
                }
            else:
                eff_stats = dict(lv50_stats)

            # True 0-255 base stats approximation from Champions Lv.50 0-point stats
            is_shedinja = name_low == "shedinja"
            true_base_stats = {
                "hp": 1 if is_shedinja else max(1, lv50_stats["hp"] - 75),
                "attack": max(5, lv50_stats["attack"] - 20),
                "defense": max(5, lv50_stats["defense"] - 20),
                "sp_attack": max(5, lv50_stats["sp_attack"] - 20),
                "sp_defense": max(5, lv50_stats["sp_defense"] - 20),
                "speed": max(5, lv50_stats["speed"] - 20),
            }

            # Collect meaningful moves (>= 5% usage or top 6)
            moves_usage = usage.get("moves") or []
            relevant_moves: dict[str, float] = {}
            for m_idx, m in enumerate(moves_usage):
                m_name = (m["name"] if isinstance(m, dict) else str(m)).strip().lower()
                m_pct = parse_pct(m.get("usage", "15")) if isinstance(m, dict) else 15.0
                if m_pct >= 5.0 or m_idx < 6:
                    relevant_moves[m_name] = m_pct

            # Collect meaningful abilities (>= 10% usage + dominant Mega ability)
            abilities_usage = usage.get("abilities") or []
            relevant_abilities: set[str] = set()
            for a_idx, a in enumerate(abilities_usage):
                a_name = (a["name"] if isinstance(a, dict) else str(a)).strip().lower()
                a_pct = parse_pct(a.get("usage", "20")) if isinstance(a, dict) else 20.0
                if a_pct >= 10.0 or a_idx == 0:
                    relevant_abilities.add(a_name)
            if primary_mega_form:
                for ma in primary_mega_form.get("abilities") or []:
                    relevant_abilities.add(str(ma).strip().lower())

            # Detect roles accurately
            roles: dict[str, int] = {}
            if "drizzle" in relevant_abilities:
                roles["rain_setter"] = 1
            if "drought" in relevant_abilities or "orichalcum pulse" in relevant_abilities:
                roles["sun_setter"] = 1
            if "snow warning" in relevant_abilities:
                roles["snow_setter"] = 1
            if "sand stream" in relevant_abilities:
                roles["sand_setter"] = 1

            if relevant_moves.get("trick room", 0) >= 8.0:
                roles["trick_room_setter"] = 1
            if relevant_moves.get("tailwind", 0) >= 8.0:
                roles["tailwind_setter"] = 1
            if any(relevant_moves.get(sm, 0) >= 8.0 for sm in _SPEED_SPREAD_MOVES):
                roles["speed_control_spread"] = 1
            if relevant_moves.get("fake out", 0) >= 8.0:
                roles["fake_out"] = 1
            if any(relevant_moves.get(rm, 0) >= 8.0 for rm in _REDIRECT_MOVES):
                roles["redirector"] = 1
            if "intimidate" in relevant_abilities:
                roles["intimidate"] = 1
            if any(relevant_moves.get(pm, 0) >= 8.0 for pm in _PIVOT_MOVES):
                roles["pivot"] = 1
            if relevant_moves.get("wide guard", 0) >= 6.0:
                roles["wide_guard"] = 1
            if any(relevant_moves.get(pm, 0) >= 10.0 for pm in _PROTECT_MOVES):
                roles["protect_user"] = 1

            if "swift swim" in relevant_abilities or relevant_moves.get("electro shot", 0) >= 15.0:
                roles["rain_abuser"] = 1
            if "chlorophyll" in relevant_abilities or "solar power" in relevant_abilities or "protosynthesis" in relevant_abilities:
                roles["sun_abuser"] = 1
            if "sand rush" in relevant_abilities or "sand force" in relevant_abilities:
                roles["sand_abuser"] = 1
            if "slush rush" in relevant_abilities or (
                "ice" in [t.lower() for t in eff_types] and relevant_moves.get("blizzard", 0) >= 25.0
            ):
                roles["snow_abuser"] = 1

            # Speed tiers (using Lv.50 0-point speed: <= 75 is <= 55 raw base; >= 125 is >= 105 raw base)
            if eff_stats["speed"] <= 75:
                roles["trick_room_abuser"] = 1
            if eff_stats["speed"] >= 125:
                roles["fast_sweeper"] = 1

            is_physical = eff_stats["attack"] >= eff_stats["sp_attack"] + 10 or (
                eff_stats["attack"] >= 115 and eff_stats["attack"] >= eff_stats["sp_attack"]
            )
            is_special = eff_stats["sp_attack"] >= eff_stats["attack"] + 10 or (
                eff_stats["sp_attack"] >= 115 and eff_stats["sp_attack"] > eff_stats["attack"]
            )

            entry = {
                "idx": idx,
                "name": name,
                "name_low": name_low,
                "types": raw_types,
                "effective_types": eff_types,
                "baseStats": lv50_stats,
                "effectiveStats": eff_stats,
                "trueBaseStats": true_base_stats,
                "availableForms": raw.get("availableForms") or [],
                "usageData": usage,
                "builds": raw.get("builds") or {},
                "requires_item": raw.get("requires_item"),
                "roles": roles,
                "relevant_abilities": relevant_abilities,
                "relevant_moves": relevant_moves,
                "mega_rely": mega_rely,
                "has_mega": any(str(f.get("formName", "")).lower().startswith("mega ") for f in (raw.get("availableForms") or [])),
                "top_item": top_item,
                "top_item_pct": top_item_pct,
                "is_physical": is_physical,
                "is_special": is_special,
            }
            self.entries.append(entry)
            self.name_to_idx[name_low] = idx
            self.pokemon_map[name_low] = entry

        self.num_pokemon = len(self.entries)

        # Second pass: compute empirical Meta Centrality & Pairwise Teammate Matrix
        centrality = np.zeros(self.num_pokemon, dtype=np.float32)
        self.pair_matrix = np.zeros((self.num_pokemon, self.num_pokemon), dtype=np.float32)

        for i, entry in enumerate(self.entries):
            teammates = (entry["usageData"] or {}).get("teammates") or []
            for rank_idx, tm in enumerate(teammates[:12]):
                tm_name = (tm.get("name") if isinstance(tm, dict) else str(tm) or "").strip().lower()
                j = self.name_to_idx.get(tm_name)
                if j is None or j == i:
                    continue
                weight = max(1.0, 12.0 - rank_idx)
                centrality[j] += weight
                # Directed rank bonus symmetrized into pair_matrix
                pair_bonus = max(1.5, 9.0 - 0.65 * rank_idx)
                self.pair_matrix[i, j] += pair_bonus
                self.pair_matrix[j, i] += pair_bonus * 0.65

        # Cap pair bonus between any single pair so one duo doesn't dominate
        np.clip(self.pair_matrix, 0.0, 14.0, out=self.pair_matrix)
        np.fill_diagonal(self.pair_matrix, 0.0)

        max_cent = float(np.max(centrality)) if self.num_pokemon > 0 else 1.0
        # Smooth log-scaled viability score in [0, 1]
        self.meta_scores = np.log1p(centrality) / math.log1p(max(1.0, max_cent))

        for i, entry in enumerate(self.entries):
            ms = float(self.meta_scores[i])
            entry["metaScore"] = round(ms * 100.0, 1)
            entry["centralityRaw"] = float(centrality[i])
            if ms >= 0.78:
                entry["tier"] = "S"
            elif ms >= 0.58:
                entry["tier"] = "A"
            elif ms >= 0.35:
                entry["tier"] = "B"
            else:
                entry["tier"] = "C"

        # Precompute matrices for ultra-fast vectorized NumPy scoring
        self.type_onehot = np.zeros((self.num_pokemon, 18), dtype=np.float32)
        self.weak_matrix = np.zeros((self.num_pokemon, 18), dtype=np.float32)   # 1 if mult >= 2
        self.resist_matrix = np.zeros((self.num_pokemon, 18), dtype=np.float32) # 1 if mult <= 0.5
        self.role_matrix = np.zeros((self.num_pokemon, len(ALL_ROLES)), dtype=np.float32)
        self.mega_rely_vec = np.zeros(self.num_pokemon, dtype=np.float32)
        self.phys_vec = np.zeros(self.num_pokemon, dtype=np.float32)
        self.spec_vec = np.zeros(self.num_pokemon, dtype=np.float32)
        self.feature_matrix = np.zeros((self.num_pokemon, 18 + len(ALL_ROLES) + 7), dtype=np.float32)

        for i, entry in enumerate(self.entries):
            t_indices = [TYPE_TO_IDX[t.lower()] for t in entry["effective_types"] if t.lower() in TYPE_TO_IDX]
            if not t_indices:
                t_indices = [0]
            for ti in t_indices:
                self.type_onehot[i, ti] = 1.0

            # Defensive multipliers per attacking type
            for atk_idx in range(18):
                mult = 1.0
                for def_idx in t_indices:
                    mult *= float(TYPE_MATRIX[atk_idx, def_idx])
                # Check ability immunities
                atk_name = ALL_TYPES[atk_idx]
                for ab_name, imm_type in _IMMUNITY_ABILITIES.items():
                    if imm_type == atk_name and ab_name in entry["relevant_abilities"]:
                        mult = 0.0
                        break
                if mult >= 2.0:
                    self.weak_matrix[i, atk_idx] = 1.0
                elif mult <= 0.5:
                    self.resist_matrix[i, atk_idx] = 1.0

            for r_name, r_idx in ROLE_TO_IDX.items():
                if entry["roles"].get(r_name, 0) > 0:
                    self.role_matrix[i, r_idx] = 1.0

            self.mega_rely_vec[i] = 1.0 if entry["mega_rely"] else 0.0
            self.phys_vec[i] = 1.0 if entry["is_physical"] else 0.0
            self.spec_vec[i] = 1.0 if entry["is_special"] else 0.0

            # Feature vector (18 types + 19 roles + 6 normalized stats + 1 meta score = 44 dims)
            es = entry["effectiveStats"]
            stats_norm = np.array([
                es["hp"] / 260.0,
                es["attack"] / 220.0,
                es["defense"] / 220.0,
                es["sp_attack"] / 220.0,
                es["sp_defense"] / 220.0,
                es["speed"] / 220.0,
                float(self.meta_scores[i]),
            ], dtype=np.float32)
            self.feature_matrix[i] = np.concatenate([
                self.type_onehot[i],
                self.role_matrix[i],
                np.clip(stats_norm, 0.0, 1.0),
            ])

    @property
    def feature_dim(self) -> int:
        return self.feature_matrix.shape[1]

    def score_combinations_batch(self, combo_indices: np.ndarray) -> np.ndarray:
        """
        Vectorized VGC scorer for (B, 6) integer index arrays.
        Evaluates tens of thousands of candidate 6-Pokémon teams in milliseconds.
        """
        if combo_indices.ndim == 1:
            combo_indices = combo_indices[None, :]
        B = combo_indices.shape[0]
        if B == 0:
            return np.zeros(0, dtype=np.float32)

        # (B, 6, 18) -> (B, 18)
        type_counts = self.type_onehot[combo_indices].sum(axis=1)
        unique_types = (type_counts > 0).sum(axis=1).astype(np.float32)
        stacked_types = np.maximum(0.0, type_counts - 2.0).sum(axis=1)  # penalty per type above 2

        weak_counts = self.weak_matrix[combo_indices].sum(axis=1)      # (B, 18)
        resist_counts = self.resist_matrix[combo_indices].sum(axis=1)  # (B, 18)

        # Unmitigated shared weaknesses (3 weak with <2 resists, or 4+ weak)
        unmitigated_3 = ((weak_counts == 3) & (resist_counts < 2)).sum(axis=1).astype(np.float32)
        mitigated_3 = ((weak_counts == 3) & (resist_counts >= 2)).sum(axis=1).astype(np.float32)
        severe_4plus = (weak_counts >= 4).sum(axis=1).astype(np.float32)
        well_covered = ((weak_counts <= 2) & (resist_counts >= 2)).sum(axis=1).astype(np.float32)

        # Classic defensive cores
        has_fwg = (
            (type_counts[:, TYPE_TO_IDX["fire"]] > 0)
            & (type_counts[:, TYPE_TO_IDX["water"]] > 0)
            & (type_counts[:, TYPE_TO_IDX["grass"]] > 0)
        ).astype(np.float32)
        has_dfs = (
            (type_counts[:, TYPE_TO_IDX["dragon"]] > 0)
            & (type_counts[:, TYPE_TO_IDX["fairy"]] > 0)
            & (type_counts[:, TYPE_TO_IDX["steel"]] > 0)
        ).astype(np.float32)

        defensive_score = (
            85.0
            + unique_types * 7.5
            + well_covered * 2.5
            + has_fwg * 28.0
            + has_dfs * 28.0
            - stacked_types * 55.0
            - mitigated_3 * 14.0
            - unmitigated_3 * 42.0
            - severe_4plus * 95.0
        )

        # Roles (B, R)
        rc = self.role_matrix[combo_indices].sum(axis=1)
        r_rain_set = rc[:, ROLE_TO_IDX["rain_setter"]]
        r_sun_set = rc[:, ROLE_TO_IDX["sun_setter"]]
        r_snow_set = rc[:, ROLE_TO_IDX["snow_setter"]]
        r_sand_set = rc[:, ROLE_TO_IDX["sand_setter"]]
        r_tr_set = rc[:, ROLE_TO_IDX["trick_room_setter"]]
        r_tw_set = rc[:, ROLE_TO_IDX["tailwind_setter"]]
        r_sp_spread = rc[:, ROLE_TO_IDX["speed_control_spread"]]
        r_fake_out = rc[:, ROLE_TO_IDX["fake_out"]]
        r_redir = rc[:, ROLE_TO_IDX["redirector"]]
        r_intim = rc[:, ROLE_TO_IDX["intimidate"]]
        r_pivot = rc[:, ROLE_TO_IDX["pivot"]]
        r_wg = rc[:, ROLE_TO_IDX["wide_guard"]]
        r_prot = rc[:, ROLE_TO_IDX["protect_user"]]
        r_rain_ab = rc[:, ROLE_TO_IDX["rain_abuser"]]
        r_sun_ab = rc[:, ROLE_TO_IDX["sun_abuser"]]
        r_sand_ab = rc[:, ROLE_TO_IDX["sand_abuser"]]
        r_snow_ab = rc[:, ROLE_TO_IDX["snow_abuser"]]
        r_tr_ab = rc[:, ROLE_TO_IDX["trick_room_abuser"]]
        r_fast = rc[:, ROLE_TO_IDX["fast_sweeper"]]

        has_speed_ctrl = ((r_tr_set + r_tw_set) >= 1).astype(np.float32)
        dual_speed_ctrl = ((r_tr_set + r_tw_set + r_sp_spread * 0.5) >= 2).astype(np.float32)
        no_speed_ctrl = ((r_tr_set + r_tw_set + r_sp_spread) == 0).astype(np.float32)

        phys_cnt = self.phys_vec[combo_indices].sum(axis=1)
        spec_cnt = self.spec_vec[combo_indices].sum(axis=1)
        balanced_offense = ((phys_cnt >= 2) & (spec_cnt >= 2)).astype(np.float32)
        lopsided_offense = ((phys_cnt == 0) | (spec_cnt == 0)).astype(np.float32)

        role_score = (
            has_speed_ctrl * 42.0
            + dual_speed_ctrl * 18.0
            - no_speed_ctrl * 55.0
            + (r_fake_out >= 1).astype(np.float32) * 32.0
            + (r_intim >= 1).astype(np.float32) * 26.0
            + (r_redir >= 1).astype(np.float32) * 22.0
            + (r_pivot >= 1).astype(np.float32) * 18.0
            + (r_wg >= 1).astype(np.float32) * 12.0
            + np.minimum(r_prot, 4.0) * 6.0
            - (r_prot == 0).astype(np.float32) * 40.0
            + balanced_offense * 28.0
            - lopsided_offense * 45.0
        )

        # Weather & speed mode synergy
        weather_types_present = (
            (r_rain_set > 0).astype(np.int32)
            + (r_sun_set > 0).astype(np.int32)
            + (r_snow_set > 0).astype(np.int32)
            + (r_sand_set > 0).astype(np.int32)
        )
        weather_conflict = np.maximum(0, weather_types_present - 1).astype(np.float32)

        rain_syn = ((r_rain_set > 0) & (r_rain_ab > 0)).astype(np.float32) * 52.0
        sun_syn = ((r_sun_set > 0) & (r_sun_ab > 0)).astype(np.float32) * 52.0
        sand_syn = ((r_sand_set > 0) & ((r_sand_ab > 0) | (type_counts[:, TYPE_TO_IDX["steel"]] + type_counts[:, TYPE_TO_IDX["rock"]] + type_counts[:, TYPE_TO_IDX["ground"]] >= 2))).astype(np.float32) * 42.0
        snow_syn = ((r_snow_set > 0) & (r_snow_ab >= 1)).astype(np.float32) * 45.0

        # Anti-synergy: Sun weakens Water / Rain abusers; Rain weakens Sun abusers
        sun_anti_water = (
            (r_sun_set > 0) & (r_rain_set == 0)
            & ((r_rain_ab > 0) | (type_counts[:, TYPE_TO_IDX["water"]] >= 2))
        ).astype(np.float32) * 65.0
        rain_anti_sun = (
            (r_rain_set > 0) & (r_sun_set == 0) & (r_sun_ab > 0)
        ).astype(np.float32) * 65.0

        tr_syn = ((r_tr_set > 0) & (r_tr_ab >= 2)).astype(np.float32)
        tw_syn = ((r_tw_set > 0) & (r_fast >= 1)).astype(np.float32)
        tr_speed_clash = ((r_tr_set > 0) & (r_tw_set == 0) & (r_fast >= 3)).astype(np.float32) * 40.0

        # Mega item budget
        mega_cnt = self.mega_rely_vec[combo_indices].sum(axis=1)
        one_mega_bonus = (mega_cnt == 1).astype(np.float32) * 22.0
        two_mega_pen = (mega_cnt == 2).astype(np.float32) * 20.0
        excess_mega_pen = np.maximum(0.0, mega_cnt - 2.0) * 115.0

        # Empirical pairwise ladder synergy across all 15 pairs in the 6-mon team
        pair_sum = np.zeros(B, dtype=np.float32)
        for a in range(6):
            for b in range(a + 1, 6):
                pair_sum += self.pair_matrix[combo_indices[:, a], combo_indices[:, b]]
        pair_synergy = np.minimum(95.0, pair_sum * 0.85)

        synergy_score = (
            rain_syn + sun_syn + sand_syn + snow_syn
            - sun_anti_water
            - rain_anti_sun
            + tr_syn * 45.0
            + tw_syn * 30.0
            - tr_speed_clash
            + one_mega_bonus
            - two_mega_pen
            - excess_mega_pen
            - weather_conflict * 135.0
            + pair_synergy
        )

        # Meta viability (0 - 75 pts)
        viability_score = self.meta_scores[combo_indices].sum(axis=1) * 12.5

        return (defensive_score + role_score + synergy_score + viability_score).astype(np.float32)

    def evaluate_team_detailed(self, chosen_names: list[str]) -> dict[str, Any]:
        """Full structured breakdown for UI rendering & API responses."""
        indices = [self.name_to_idx[n.lower()] for n in chosen_names if n and n.lower() in self.name_to_idx]
        if len(indices) < 6:
            # Pad safely if fewer than 6 passed
            while len(indices) < 6 and len(indices) > 0:
                indices.append(indices[-1])

        arr = np.array(indices[:6], dtype=np.int32)
        entries = [self.entries[i] for i in arr]

        type_counts = self.type_onehot[arr].sum(axis=0)
        unique_types = [ALL_TYPES[i] for i in range(18) if type_counts[i] > 0]
        weak_counts = self.weak_matrix[arr].sum(axis=0)
        resist_counts = self.resist_matrix[arr].sum(axis=0)

        breakdown: list[str] = []
        shared_weaknesses: list[dict[str, Any]] = []
        for ti in range(18):
            wc = int(weak_counts[ti])
            rc_val = int(resist_counts[ti])
            if wc >= 3:
                t_label = ALL_TYPES[ti].title()
                shared_weaknesses.append({
                    "type": t_label,
                    "weakCount": wc,
                    "resistCount": rc_val,
                })
                if wc >= 4:
                    breakdown.append(f"-95 Critical Shared {t_label} Weakness ({wc} weak, {rc_val} resist)")
                elif rc_val < 2:
                    breakdown.append(f"-42 Unmitigated {t_label} Weakness ({wc} weak, {rc_val} resist)")
                else:
                    breakdown.append(f"-14 {t_label} Weakness Covered by {rc_val} Resists")

        has_fwg = all(type_counts[TYPE_TO_IDX[t]] > 0 for t in ("fire", "water", "grass"))
        has_dfs = all(type_counts[TYPE_TO_IDX[t]] > 0 for t in ("dragon", "fairy", "steel"))
        if has_fwg:
            breakdown.append("+28 Fire / Water / Grass Core")
        if has_dfs:
            breakdown.append("+28 Dragon / Fairy / Steel Core")
        breakdown.append(f"+{int(round(len(unique_types) * 7.5))} Type Diversity ({len(unique_types)} unique types)")

        # Compute sub-scores matching score_combinations_batch
        total_score = float(self.score_combinations_batch(arr)[0])

        # Reconstruct sub-scores cleanly for UI progress bars
        stacked_types = float(np.maximum(0.0, type_counts - 2.0).sum())
        unmitigated_3 = float(((weak_counts == 3) & (resist_counts < 2)).sum())
        mitigated_3 = float(((weak_counts == 3) & (resist_counts >= 2)).sum())
        severe_4plus = float((weak_counts >= 4).sum())
        well_covered = float(((weak_counts <= 2) & (resist_counts >= 2)).sum())

        defensive_sub = max(0.0, (
            85.0 + len(unique_types) * 7.5 + well_covered * 2.5
            + (28.0 if has_fwg else 0.0) + (28.0 if has_dfs else 0.0)
            - stacked_types * 55.0 - mitigated_3 * 14.0 - unmitigated_3 * 42.0 - severe_4plus * 95.0
        ))

        rc = self.role_matrix[arr].sum(axis=0)
        covered_roles: list[str] = []
        role_labels = {
            "fake_out": "Fake Out",
            "tailwind_setter": "Tailwind",
            "trick_room_setter": "Trick Room",
            "intimidate": "Intimidate",
            "redirector": "Redirection",
            "pivot": "Pivot",
            "wide_guard": "Wide Guard",
        }
        for r_key, r_label in role_labels.items():
            if rc[ROLE_TO_IDX[r_key]] > 0:
                covered_roles.append(r_label)
                breakdown.append(f"Role Covered: {r_label}")

        viability_sub = float(self.meta_scores[arr].sum() * 12.5)

        pair_sum = 0.0
        top_pairs: list[tuple[float, str, str]] = []
        for a in range(6):
            for b in range(a + 1, 6):
                pv = float(self.pair_matrix[arr[a], arr[b]])
                pair_sum += pv
                if pv >= 8.0:
                    top_pairs.append((pv, entries[a]["name"], entries[b]["name"]))
        top_pairs.sort(reverse=True)
        for pv, na, nb in top_pairs[:3]:
            breakdown.append(f"+{int(round(pv * 0.85))} Ladder Core: {na} + {nb}")

        synergy_and_roles = total_score - defensive_sub - viability_sub
        role_sub = max(0.0, min(160.0, synergy_and_roles * 0.52))
        synergy_sub = max(0.0, synergy_and_roles - role_sub)

        return {
            "score": round(defensive_sub, 1),
            "totalScore": round(total_score, 1),
            "subscores": {
                "defensive": round(defensive_sub, 1),
                "roles": round(role_sub, 1),
                "synergy": round(synergy_sub, 1),
                "viability": round(viability_sub, 1),
            },
            "uniqueTypes": unique_types,
            "coveredRoles": covered_roles,
            "sharedWeaknesses": shared_weaknesses,
            "breakdown": breakdown,
        }

    def detect_archetype(self, chosen_names: list[str]) -> str:
        indices = [self.name_to_idx[n.lower()] for n in chosen_names if n and n.lower() in self.name_to_idx]
        if not indices:
            return "Balanced Goodstuff"
        rc = self.role_matrix[indices].sum(axis=0)
        rain_set = rc[ROLE_TO_IDX["rain_setter"]]
        sun_set = rc[ROLE_TO_IDX["sun_setter"]]
        sand_set = rc[ROLE_TO_IDX["sand_setter"]]
        snow_set = rc[ROLE_TO_IDX["snow_setter"]]
        tr_set = rc[ROLE_TO_IDX["trick_room_setter"]]
        tw_set = rc[ROLE_TO_IDX["tailwind_setter"]]
        rain_ab = rc[ROLE_TO_IDX["rain_abuser"]]
        sun_ab = rc[ROLE_TO_IDX["sun_abuser"]]
        tr_ab = rc[ROLE_TO_IDX["trick_room_abuser"]]

        if rain_set > 0 and rain_ab > 0:
            return "Rain Offense"
        if sun_set > 0 and sun_ab > 0:
            return "Sun Offense"
        if tr_set > 0 and tw_set > 0:
            return "TailRoom Dual Speed"
        if tr_set > 0 and tr_ab >= 2:
            return "Hard Trick Room"
        if tr_set > 0:
            return "Semi-Trick Room"
        if sand_set > 0:
            return "Sand Balance"
        if snow_set > 0:
            return "Aurora Snow Core"
        if tw_set > 0:
            return "Tailwind Offense"
        return "Balanced Goodstuff"

    def enrich_team_builds(self, chosen_names: list[str]) -> list[dict[str, Any]]:
        """
        Assigns optimal ladder-accurate builds while strictly enforcing:
        1. VGC Item Clause (no duplicate held items across all 6 members)
        2. Mega Stone Discipline (prioritizes the strongest Mega user; caps Mega Stones to max 1 per team
           unless no viable non-Mega item exists, and resolves Mega stats/abilities when holding a Mega Stone)
        3. Full usageData options preserved so the frontend Set Customizer can swap moves/items/spreads.
        """
        entries = [self.pokemon_map.get(n.lower()) for n in chosen_names]

        # Decide which single member gets the primary Mega Stone slot if multiple want one
        mega_candidates: list[tuple[float, int]] = []
        for idx, entry in enumerate(entries):
            if not entry:
                continue
            items_u = (entry["usageData"] or {}).get("items") or []
            for it in items_u[:2]:
                if is_mega_stone(it.get("name")):
                    pct = parse_pct(it.get("usage", "0"))
                    if pct >= 15.0:
                        mega_candidates.append((pct + entry["metaScore"] * 0.25, idx))
                        break
        mega_candidates.sort(reverse=True)
        designated_mega_slot = mega_candidates[0][1] if mega_candidates else -1

        used_items: set[str] = set()
        enriched: list[dict[str, Any]] = []

        # Order item assignment by highest top-item reliance first so Sash/Berry specialists get priority
        assignment_order = sorted(
            range(len(chosen_names)),
            key=lambda idx: (
                1000.0 if idx == designated_mega_slot else (entries[idx]["top_item_pct"] if entries[idx] else 0.0)
            ),
            reverse=True,
        )
        chosen_items_by_slot: dict[int, str] = {}

        fallback_pool = [
            "Sitrus Berry", "Focus Sash", "Life Orb", "Assault Vest",
            "Safety Goggles", "Clear Amulet", "Covert Cloak", "Leftovers",
            "Choice Specs", "Choice Scarf", "Rocky Helmet", "Lum Berry",
        ]

        for slot_idx in assignment_order:
            entry = entries[slot_idx]
            if not entry:
                chosen_items_by_slot[slot_idx] = "Leftovers"
                continue

            if entry.get("requires_item"):
                req = entry["requires_item"]
                chosen_items_by_slot[slot_idx] = req
                used_items.add(req.lower())
                continue

            usage = entry["usageData"] or {}
            candidates: list[str] = []
            for i_obj in usage.get("items") or []:
                i_name = i_obj["name"] if isinstance(i_obj, dict) else str(i_obj)
                if i_name:
                    candidates.append(i_name.strip())
            candidates.extend(fallback_pool)

            picked = "Sitrus Berry"
            for cand in candidates:
                c_low = cand.lower()
                if c_low in _INVALID_ITEM_TOKENS or c_low in used_items:
                    continue
                if is_mega_stone(cand) and slot_idx != designated_mega_slot:
                    continue
                picked = cand
                used_items.add(c_low)
                break
            chosen_items_by_slot[slot_idx] = picked

        for slot_idx, raw_name in enumerate(chosen_names):
            entry = entries[slot_idx]
            if not entry:
                continue

            item = chosen_items_by_slot[slot_idx]
            usage = entry["usageData"] or {}
            mega_form = resolve_mega_form(entry, item)

            # Ability selection: base ability for Showdown paste + Mega ability note if Mega
            abilities_u = usage.get("abilities") or []
            base_ability = abilities_u[0]["name"] if abilities_u else "Unknown"
            mega_ability = None
            if mega_form and mega_form.get("abilities"):
                mega_ability = mega_form["abilities"][0]

            # Moves selection: if Assault Vest was assigned, filter out status moves like Protect!
            moves_u = [m["name"] if isinstance(m, dict) else str(m) for m in (usage.get("moves") or [])]
            if item.lower() == "assault vest":
                non_protect = [
                    m for m in moves_u
                    if m.lower() not in _PROTECT_MOVES
                    and m.lower() not in {"tailwind", "trick room", "taunt", "will-o-wisp", "Thunder Wave".lower(), "spore", "rage powder", "follow me", "helping hand", "parting shot", "swords dance", "nasty plot", "calm mind", "dragon dance"}
                ]
                moves = non_protect[:4] if len(non_protect) >= 4 else moves_u[:4]
            else:
                moves = moves_u[:4]

            if len(moves) < 4:
                for fb in ["Protect", "Tera Blast", "Helping Hand", "Facade"]:
                    if len(moves) >= 4:
                        break
                    if fb not in moves:
                        moves.append(fb)

            natures_u = usage.get("natures") or []
            nature = natures_u[0]["name"] if natures_u else "Adamant"

            evs_u = usage.get("evs") or []
            evs = evs_u[0]["name"] if evs_u else "32 HP / 32 Atk / 2 Spe"

            tera_u = usage.get("teraTypes") or []
            tera_type = tera_u[0]["name"] if tera_u else entry["types"][0]

            # Active stats (Mega stats if holding Mega Stone, else Lv.50 base stats)
            if mega_form and mega_form.get("stats"):
                ms = mega_form["stats"]
                active_lv50 = {
                    "hp": int(ms.get("hp", entry["baseStats"]["hp"])),
                    "attack": int(ms.get("atk", entry["baseStats"]["attack"])),
                    "defense": int(ms.get("def", entry["baseStats"]["defense"])),
                    "special-attack": int(ms.get("spa", entry["baseStats"]["sp_attack"])),
                    "special-defense": int(ms.get("spd", entry["baseStats"]["sp_defense"])),
                    "speed": int(ms.get("spe", entry["baseStats"]["speed"])),
                }
                active_types = [t.strip() for t in str(mega_form.get("types", "")).split("/") if t.strip()] or entry["types"]
            else:
                active_lv50 = {
                    "hp": entry["baseStats"]["hp"],
                    "attack": entry["baseStats"]["attack"],
                    "defense": entry["baseStats"]["defense"],
                    "special-attack": entry["baseStats"]["sp_attack"],
                    "special-defense": entry["baseStats"]["sp_defense"],
                    "speed": entry["baseStats"]["speed"],
                }
                active_types = list(entry["types"])

            tbs = entry["trueBaseStats"]
            is_shed = entry["name_low"] == "shedinja"
            stats_list = [
                {
                    "name": "hp",
                    "lv50_stat": active_lv50["hp"],
                    "base_stat": 1 if is_shed else max(1, active_lv50["hp"] - 75),
                },
                {
                    "name": "attack",
                    "lv50_stat": active_lv50["attack"],
                    "base_stat": max(5, active_lv50["attack"] - 20),
                },
                {
                    "name": "defense",
                    "lv50_stat": active_lv50["defense"],
                    "base_stat": max(5, active_lv50["defense"] - 20),
                },
                {
                    "name": "special-attack",
                    "lv50_stat": active_lv50["special-attack"],
                    "base_stat": max(5, active_lv50["special-attack"] - 20),
                },
                {
                    "name": "special-defense",
                    "lv50_stat": active_lv50["special-defense"],
                    "base_stat": max(5, active_lv50["special-defense"] - 20),
                },
                {
                    "name": "speed",
                    "lv50_stat": active_lv50["speed"],
                    "base_stat": max(5, active_lv50["speed"] - 20),
                },
            ]

            enriched.append({
                "name": entry["name"],
                "activeForm": mega_form["formName"] if mega_form else entry["name"],
                "isMega": bool(mega_form),
                "tier": entry["tier"],
                "metaScore": entry["metaScore"],
                "types": active_types,
                "baseTypes": entry["types"],
                "roles": list(entry["roles"].keys()),
                "build": {
                    "ability": base_ability,
                    "megaAbility": mega_ability,
                    "item": item,
                    "nature": nature,
                    "evs": evs,
                    "teraType": tera_type,
                    "moves": moves,
                },
                "options": {
                    "moves": (usage.get("moves") or [])[:12],
                    "items": (usage.get("items") or [])[:8],
                    "abilities": (usage.get("abilities") or [])[:4],
                    "natures": (usage.get("natures") or [])[:6],
                    "evs": (usage.get("evs") or [])[:6],
                    "teraTypes": (usage.get("teraTypes") or [])[:6],
                },
                "buildName": "champions_ladder",
                "isAutoGenerated": False,
                "stats": stats_list,
                "baseBst": sum(tbs.values()),
            })

        return enriched


# Singleton catalog instance for fast reuse across requests
_GLOBAL_CATALOG: PokemonCatalog | None = None


def get_catalog(json_path: str = "./data/pokemon.json") -> PokemonCatalog:
    global _GLOBAL_CATALOG
    if _GLOBAL_CATALOG is None:
        _GLOBAL_CATALOG = PokemonCatalog(json_path=json_path)
    return _GLOBAL_CATALOG
