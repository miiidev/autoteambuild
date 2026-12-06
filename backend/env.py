from __future__ import annotations

import random
import gymnasium as gym
from gymnasium import spaces
import numpy as np

from scoring import get_catalog


class PokemonTeambuildingEnv(gym.Env):
    """
    Gymnasium environment for Pokémon VGC / Champions Doubles 6-slot team drafting
    over up to 50 candidate pool slots, supporting pre-locked core members.
    """

    def __init__(
        self,
        pool_names: list[str] | None = None,
        json_path: str = "./data/pokemon.json",
        locked_names: list[str] | None = None,
    ):
        super().__init__()
        self.catalog = get_catalog(json_path=json_path)
        self.pokemon_map = self.catalog.pokemon_map
        self.pool_size = 50
        self.feature_dim = self.catalog.feature_dim

        self.fixed_pool_indices: list[int] | None = None
        if pool_names:
            known_indices: list[int] = []
            seen: set[int] = set()
            for name in pool_names:
                if not name:
                    continue
                idx = self.catalog.name_to_idx.get(name.strip().lower())
                if idx is not None and idx not in seen:
                    seen.add(idx)
                    known_indices.append(idx)
            if len(known_indices) > self.pool_size:
                known_indices = known_indices[: self.pool_size]
            if len(known_indices) < 6:
                raise ValueError(
                    f"Need at least 6 recognized Pokémon to build a team, got {len(known_indices)}."
                )
            self.fixed_pool_indices = known_indices

        self.locked_catalog_indices: list[int] | None = None
        if locked_names:
            if not self.fixed_pool_indices:
                raise ValueError("locked_names requires an explicit pool_names to lock against.")
            locked_idxs: list[int] = []
            for name in locked_names:
                if not name:
                    continue
                idx = self.catalog.name_to_idx.get(name.strip().lower())
                if idx is None:
                    raise ValueError(f"Unrecognized locked Pokémon: {name}")
                if idx not in self.fixed_pool_indices:
                    raise ValueError(f"Locked Pokémon must also be part of the pool: {name}")
                if idx not in locked_idxs:
                    locked_idxs.append(idx)
            if len(locked_idxs) > 6:
                raise ValueError(f"Cannot lock more than 6 Pokémon, got {len(locked_idxs)}.")
            self.locked_catalog_indices = locked_idxs

        self.action_space = spaces.Discrete(self.pool_size)
        self.observation_space = spaces.Box(
            low=0.0,
            high=1.0,
            shape=(self.pool_size * (2 + self.feature_dim),),
            dtype=np.float32,
        )

        # Runtime state buffers
        self.pool_catalog_indices = np.full(self.pool_size, -1, dtype=np.int32)
        self.pool_names: list[str | None] = [None] * self.pool_size
        self.available_pool = np.zeros(self.pool_size, dtype=np.int32)
        self.chosen_team = np.zeros(self.pool_size, dtype=np.int32)
        self.pool_features = np.zeros((self.pool_size, self.feature_dim), dtype=np.float32)
        self.current_team_size = 0
        self.prev_potential = 0.0

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        rng = self.np_random

        self.pool_catalog_indices.fill(-1)
        self.available_pool.fill(0)
        self.chosen_team.fill(0)
        self.pool_features.fill(0.0)
        self.current_team_size = 0
        self.prev_potential = 0.0

        if self.fixed_pool_indices is not None:
            valid_count = len(self.fixed_pool_indices)
            self.pool_catalog_indices[:valid_count] = self.fixed_pool_indices
            self.available_pool[:valid_count] = 1
            if self.locked_catalog_indices:
                for l_idx in self.locked_catalog_indices:
                    slot = self.fixed_pool_indices.index(l_idx)
                    self.chosen_team[slot] = 1
                self.current_team_size = len(self.locked_catalog_indices)
        else:
            # Generalized training curriculum:
            # Vary pool sizes (12..50) and randomly pre-lock 0..3 Pokémon in 45% of episodes
            # so the agent excels at both small draft pools, full 50-slot boxes, and locked cores.
            valid_count = int(rng.integers(12, self.pool_size + 1))
            sampled = rng.choice(self.catalog.num_pokemon, size=valid_count, replace=False)
            self.pool_catalog_indices[:valid_count] = sampled
            self.available_pool[:valid_count] = 1

            if float(rng.random()) < 0.45:
                n_locks = int(rng.integers(1, 4))
                lock_slots = rng.choice(valid_count, size=n_locks, replace=False)
                self.chosen_team[lock_slots] = 1
                self.current_team_size = n_locks

        self.pool_names = [
            self.catalog.entries[int(ci)]["name"] if ci >= 0 else None
            for ci in self.pool_catalog_indices
        ]
        valid_mask = self.pool_catalog_indices >= 0
        self.pool_features[valid_mask] = self.catalog.feature_matrix[self.pool_catalog_indices[valid_mask]]
        self.prev_potential = self._partial_potential()

        return self._get_obs(), {}

    def _partial_potential(self) -> float:
        chosen_slots = np.where(self.chosen_team == 1)[0]
        if len(chosen_slots) == 0:
            return 0.0
        cat_idxs = self.pool_catalog_indices[chosen_slots]
        cat_idxs = cat_idxs[cat_idxs >= 0]
        if len(cat_idxs) == 0:
            return 0.0
        # Incremental viability + unique typing + pairwise ladder synergy potential
        viab = float(self.catalog.meta_scores[cat_idxs].sum() * 12.5)
        unique_t = float((self.catalog.type_onehot[cat_idxs].sum(axis=0) > 0).sum() * 7.5)
        pair_s = 0.0
        for a in range(len(cat_idxs)):
            for b in range(a + 1, len(cat_idxs)):
                pair_s += float(self.catalog.pair_matrix[cat_idxs[a], cat_idxs[b]]) * 0.85
        return viab + unique_t + min(95.0, pair_s)

    def _get_obs(self) -> np.ndarray:
        return np.concatenate([
            self.available_pool.astype(np.float32),
            self.chosen_team.astype(np.float32),
            self.pool_features.ravel(),
        ]).astype(np.float32)

    def get_action_mask(self) -> np.ndarray:
        return ((self.available_pool == 1) & (self.chosen_team == 0)).astype(bool)

    def step(self, action: int):
        action = int(action)
        self.chosen_team[action] = 1
        self.current_team_size += 1

        terminated = self.current_team_size >= 6
        if terminated:
            final_score = float(self.calculate_heuristic_reward())
            reward = final_score - self.prev_potential
            self.prev_potential = final_score
        else:
            new_pot = self._partial_potential()
            reward = new_pot - self.prev_potential
            self.prev_potential = new_pot
        return self._get_obs(), reward, terminated, False, {}

    def calculate_heuristic_reward(self) -> float:
        chosen_slots = np.where(self.chosen_team == 1)[0]
        cat_indices = self.pool_catalog_indices[chosen_slots]
        cat_indices = cat_indices[cat_indices >= 0]
        if len(cat_indices) < 6:
            return 0.0
        return float(self.catalog.score_combinations_batch(cat_indices[:6])[0])
