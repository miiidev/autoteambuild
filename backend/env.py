import gymnasium as gym
from gymnasium import spaces
import numpy as np
import json
import os
import random

class PokemonTeambuildingEnv(gym.Env):
    def __init__(self, pool_names: list[str] = None, json_path: str = "./data/pokemon.json", locked_names: list[str] = None):
        super().__init__()
        
        # 1. Load your exact pokemon.json data.
        # Resolve relative to this file's location, not the process's current
        # working directory - cwd varies depending on how/where the script or
        # server was launched (e.g. `cd backend && uvicorn server:app` vs
        # running train.py from the project root), so a plain relative path
        # like "src/data/pokemon.json" silently resolves to the wrong place
        # depending on invocation.
        this_dir = os.path.dirname(os.path.abspath(__file__))
        candidate_paths = [
            json_path,  # as given - honors absolute paths or a deliberately-relative cwd path
            os.path.join(this_dir, json_path),               # relative to this file's directory
            os.path.join(this_dir, "..", json_path),          # relative to this file's parent (project root)
            os.path.join(this_dir, "pokemon.json"),           # flat fallback next to env.py
        ]

        resolved_path = next((p for p in candidate_paths if os.path.exists(p)), None)
        if resolved_path is None:
            tried = "\n  ".join(os.path.normpath(p) for p in candidate_paths)
            raise FileNotFoundError(
                f"Could not find pokemon.json. Tried:\n  {tried}\n"
                f"Pass an explicit json_path=... to PokemonTeambuildingEnv(), "
                f"or run from a directory where one of the above resolves."
            )

        with open(resolved_path, "r", encoding="utf-8") as f:
            raw_data = json.load(f)
            
        # 2. Build the pokemon_map mirroring toPokemonEntry & role injection logic
        self.pokemon_map = {}
        
        # Exact thresholds ported from roleInjection.ts
        FAST_SPEED_THRESHOLD = 110
        SLOW_SPEED_THRESHOLD = 50
        
        for raw in raw_data:
            name_low = raw["name"].lower()
            
            # --- PORTED: toPokemonEntry (from teamEvaluator.ts) ---
            p_data = {
                "name": raw["name"],
                "types": raw.get("types") if raw.get("types") else ["Normal"],
                "roles": raw.get("roles") if raw.get("roles") else {"offmeta": 1},
                "archetypes": raw.get("archetypes") if raw.get("archetypes") else ["offmeta"],
                "builds": raw.get("builds") if raw.get("builds") else {},
                "usageData": raw.get("usageData"),
                "requires_item": raw.get("requires_item"),
                "baseStats": raw.get("baseStats"),
                "availableForms": raw.get("availableForms")
            }
            
            # --- PORTED: activeBuild selection & collectKnownMoves (from roleInjection.ts) ---
            build_values = list(p_data["builds"].values())
            active_build = build_values[0] if build_values else None
            
            all_moves = set()
            
            # Extract from active build
            if active_build and "moves" in active_build:
                for m in active_build["moves"]:
                    if isinstance(m, str):
                        all_moves.add(m.lower())
            
            # Extract from usageData.moves (handles array of strings, array of objects, or dictionaries)
            usage_data = p_data.get("usageData")
            if usage_data and "moves" in usage_data:
                usage_moves = usage_data["moves"]
                if isinstance(usage_moves, list):
                    for m in usage_moves:
                        move_str = m if isinstance(m, str) else m.get("name")
                        if isinstance(move_str, str) and move_str:
                            all_moves.add(move_str.lower())
                elif isinstance(usage_moves, dict):
                    for m in usage_moves.keys():
                        if isinstance(m, str):
                            all_moves.add(m.lower())
                            
            # --- PORTED: Simulating liveData.abilities & liveData.stats ---
            all_abilities = set()
            if usage_data and "abilities" in usage_data:
                for a in usage_data["abilities"]:
                    ability_str = a if isinstance(a, str) else a.get("name")
                    if isinstance(ability_str, str) and ability_str:
                        all_abilities.add(ability_str.lower())
            if active_build and "ability" in active_build:
                all_abilities.add(active_build["ability"].lower())
            if p_data.get("availableForms"):
                for form in p_data["availableForms"]:
                    for a in form.get("abilities", []):
                        all_abilities.add(a.lower())

            # Safely capture the Speed stat for thresholding
            speed_stat = 100
            if p_data.get("baseStats") and "speed" in p_data["baseStats"]:
                speed_stat = p_data["baseStats"]["speed"]
            elif p_data.get("availableForms") and len(p_data["availableForms"]) > 0:
                first_form_stats = p_data["availableForms"][0].get("stats", {})
                speed_stat = first_form_stats.get("spe", first_form_stats.get("speed", 100))

            # --- PORTED: injectRolesFromLiveData (from roleInjection.ts) ---
            if "drizzle" in all_abilities: p_data["roles"]["rain_setter"] = 1
            if "drought" in all_abilities: p_data["roles"]["sun_setter"] = 1
            if "snow warning" in all_abilities: p_data["roles"]["snow_setter"] = 1
            if "sand stream" in all_abilities: p_data["roles"]["sand_setter"] = 1

            if "trick room" in all_moves: p_data["roles"]["trick_room_setter"] = 1
            if "tailwind" in all_moves: p_data["roles"]["tailwind_setter"] = 1
            if "fake out" in all_moves: p_data["roles"]["fake_out"] = 1
            if "follow me" in all_moves or "rage powder" in all_moves: p_data["roles"]["redirector"] = 1
            if "intimidate" in all_abilities: p_data["roles"]["intimidate"] = 1

            if "swift swim" in all_abilities: p_data["roles"]["rain_abuser"] = 1
            if "chlorophyll" in all_abilities: p_data["roles"]["sun_abuser"] = 1
            
            if speed_stat <= SLOW_SPEED_THRESHOLD:
                p_data["roles"]["trick_room_abuser"] = 1
            if speed_stat >= FAST_SPEED_THRESHOLD:
                p_data["roles"]["fast_sweeper"] = 1
                
            self.pokemon_map[name_low] = p_data
            
        self.all_pokemon_names = list(self.pokemon_map.keys())
        self.pool_size = 50

        # --- Identity Encoding Lookups ---
        self.ALL_TYPES = [
            "normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison", 
            "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"
        ]
        self.ALL_ROLES = [
            "rain_setter", "sun_setter", "snow_setter", "sand_setter", "trick_room_setter", 
            "tailwind_setter", "fake_out", "redirector", "intimidate", "rain_abuser", 
            "sun_abuser", "trick_room_abuser", "fast_sweeper"
        ]
        self.FEATURE_DIM = len(self.ALL_TYPES) + len(self.ALL_ROLES) + 6 # 18 + 13 + 6 = 37

        # Inference mode uses fixed_pool; training mode uses dynamic sampling
        self.fixed_pool = None
        if pool_names:
            lowered = [name.lower() for name in pool_names]
            known = [n for n in lowered if n in self.pokemon_map]
            unknown = [n for n in lowered if n not in self.pokemon_map]
            if unknown:
                print(f"Warning: unrecognized Pokemon names ignored: {unknown}")
            if len(known) > self.pool_size:
                print(f"Warning: pool of {len(known)} exceeds pool_size ({self.pool_size}); truncating.")
                known = known[: self.pool_size]
            if len(known) < 6:
                raise ValueError(
                    f"Need at least 6 recognized Pokemon to build a team, got {len(known)}."
                )
            self.fixed_pool = known

        # --- Locked Pokemon: pre-selected picks the agent must keep ---
        # Locking only makes sense against an explicit, fixed pool (inference
        # mode), since a dynamically-sampled training pool has no stable
        # membership to lock against.
        self.locked_names = None
        if locked_names:
            if not self.fixed_pool:
                raise ValueError(
                    "locked_names requires an explicit pool_names to lock against."
                )
            lowered_locked = [name.lower() for name in locked_names]
            if len(set(lowered_locked)) != len(lowered_locked):
                raise ValueError("Duplicate Pokemon in locked_names.")
            if len(lowered_locked) > 6:
                raise ValueError(
                    f"Cannot lock more than 6 Pokemon, got {len(lowered_locked)}."
                )
            unknown_locked = [n for n in lowered_locked if n not in self.pokemon_map]
            if unknown_locked:
                raise ValueError(f"Unrecognized locked Pokemon: {unknown_locked}")
            not_in_pool = [n for n in lowered_locked if n not in self.fixed_pool]
            if not_in_pool:
                raise ValueError(
                    f"Locked Pokemon must also be part of the pool: {not_in_pool}"
                )
            self.locked_names = lowered_locked

        self.action_space = spaces.Discrete(self.pool_size)
        # New Continuous Observation Space reflecting features
        self.observation_space = spaces.Box(
            low=0.0, 
            high=1.0, 
            shape=(self.pool_size * (2 + self.FEATURE_DIM),), 
            dtype=np.float32
        )
        
    def _encode_pokemon(self, name: str) -> np.ndarray:
        """Encodes an identity vector containing multi-hot typings, multi-hot roles, and normalized stats."""
        vector = np.zeros(self.FEATURE_DIM, dtype=np.float32)
        if not name or name.lower() not in self.pokemon_map:
            return vector
            
        p_data = self.pokemon_map[name.lower()]
        
        # 1. Multi-hot Type Vector (0-17)
        for t in p_data.get("types", ["Normal"]):
            t_low = t.lower()
            if t_low in self.ALL_TYPES:
                vector[self.ALL_TYPES.index(t_low)] = 1.0
                
        # 2. Multi-hot Role Vector (18-30)
        roles = p_data.get("roles", {})
        start_roles_idx = len(self.ALL_TYPES)
        for r_idx, role_name in enumerate(self.ALL_ROLES):
            if roles.get(role_name, 0) > 0:
                vector[start_roles_idx + r_idx] = 1.0
                
        # 3. Normalized Base Stats Vector (31-36)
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
            
        stat_keys = ["hp", "attack", "defense", "sp_attack", "sp_defense", "speed"]
        start_stats_idx = len(self.ALL_TYPES) + len(self.ALL_ROLES)
        for s_idx, key in enumerate(stat_keys):
            stat_val = base_stats.get(key, 80) if base_stats else 80
            vector[start_stats_idx + s_idx] = float(stat_val) / 255.0
            
        return vector

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        
        if self.fixed_pool:
            valid_count = len(self.fixed_pool)
            self.pool_names = list(self.fixed_pool) + [None] * (self.pool_size - valid_count)
        else:
            sample_size = min(self.pool_size, len(self.all_pokemon_names))
            self.pool_names = random.sample(self.all_pokemon_names, sample_size)
            while len(self.pool_names) < self.pool_size:
                self.pool_names.append(random.choice(self.all_pokemon_names))
            valid_count = self.pool_size
        
        self.available_pool = np.ones(self.pool_size, dtype=np.int32)
        self.available_pool[valid_count:] = 0
        self.chosen_team = np.zeros(self.pool_size, dtype=np.int32)    
        self.current_team_size = 0

        # Pre-mark locked Pokemon as already chosen. They count toward the
        # final team and reward, and the action mask (available_pool==1 &
        # chosen_team==0) automatically excludes them from being picked
        # again, so the agent only needs to fill the remaining slots.
        if self.locked_names:
            for name in self.locked_names:
                idx = self.pool_names.index(name)
                self.chosen_team[idx] = 1
            self.current_team_size = len(self.locked_names)
        
        # Build state representation vectors for the current session
        self.pool_features = np.stack([
            self._encode_pokemon(n) if n else np.zeros(self.FEATURE_DIM) for n in self.pool_names
        ]).astype(np.float32)
        
        return self._get_obs(), self._get_info()
    
    def _get_obs(self):
        return np.concatenate([
            self.available_pool.astype(np.float32), 
            self.chosen_team.astype(np.float32), 
            self.pool_features.flatten()
        ]).astype(np.float32)
    
    def get_action_mask(self):
        legal_mask = (self.available_pool == 1) & (self.chosen_team == 0)
        return legal_mask.astype(bool)
    
    def step(self, action):
        info = self._get_info()
        self.chosen_team[action] = 1
        self.current_team_size += 1
        
        terminated = self.current_team_size == 6
        reward = 0
        
        if terminated:
            reward = self.calculate_heuristic_reward()
            
        return self._get_obs(), reward, terminated, False, info

    def calculate_heuristic_reward(self):
        team_indices = np.where(self.chosen_team == 1)[0]
        team_pokemon = []
        team_names_set = set()
        
        for idx in team_indices:
            name = self.pool_names[idx]
            team_names_set.add(name)
            if name in self.pokemon_map:
                team_pokemon.append(self.pokemon_map[name])
        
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

    def _get_info(self):
        return {}