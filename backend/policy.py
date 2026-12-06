from __future__ import annotations

import gymnasium as gym
import torch
import torch.nn as nn
from sb3_contrib.common.maskable.policies import MaskableActorCriticPolicy
from stable_baselines3.common.torch_layers import BaseFeaturesExtractor


class SlotEquivariantExtractor(BaseFeaturesExtractor):
    """
    Strictly permutation-equivariant DeepSets / Team-Context Feature Extractor
    for variable 50-slot Pokémon draft pools.
    """

    def __init__(self, observation_space: gym.spaces.Box, pool_size: int = 50, hidden: int = 128):
        super().__init__(observation_space, features_dim=pool_size)

        total_flat = int(observation_space.shape[0])
        self.pool_size = pool_size
        self.raw_feat_dim = (total_flat // pool_size) - 2
        in_per_slot = 2 + self.raw_feat_dim

        self.slot_encoder = nn.Sequential(
            nn.Linear(in_per_slot, hidden),
            nn.SiLU(),
            nn.Linear(hidden, hidden),
            nn.SiLU(),
        )

        # Outputs 1 direct scalar preference logit per pool slot conditioned on team & pool context
        self.logit_head = nn.Sequential(
            nn.Linear(hidden * 3 + 2, hidden),
            nn.SiLU(),
            nn.Linear(hidden, 64),
            nn.SiLU(),
            nn.Linear(64, 1),
        )

    def encode_context(self, observations: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        bsz = observations.shape[0]
        p = self.pool_size

        avail = observations[:, :p].unsqueeze(-1)
        chosen = observations[:, p : 2 * p].unsqueeze(-1)
        feats = observations[:, 2 * p :].view(bsz, p, self.raw_feat_dim)

        slot_in = torch.cat([avail, chosen, feats], dim=-1)
        slot_emb = self.slot_encoder(slot_in)

        chosen_sum = chosen.sum(dim=1, keepdim=True)
        team_ctx = (slot_emb * chosen).sum(dim=1, keepdim=True) / chosen_sum.clamp(min=1.0)

        avail_only = (avail * (1.0 - chosen)).clamp(min=0.0)
        avail_sum = avail_only.sum(dim=1, keepdim=True)
        pool_ctx = (slot_emb * avail_only).sum(dim=1, keepdim=True) / avail_sum.clamp(min=1.0)

        # Global invariant summary for Value network: [team_ctx, pool_ctx, progress_fraction]
        progress = chosen_sum.squeeze(-1) / 6.0  # (B, 1)
        global_ctx = torch.cat([team_ctx.squeeze(1), pool_ctx.squeeze(1), progress], dim=-1)

        team_ctx_exp = team_ctx.expand(-1, p, -1)
        pool_ctx_exp = pool_ctx.expand(-1, p, -1)
        combined = torch.cat([slot_emb, team_ctx_exp, pool_ctx_exp, avail, chosen], dim=-1)
        slot_logits = self.logit_head(combined).squeeze(-1)  # (B, 50)
        return slot_logits, global_ctx

    def forward(self, observations: torch.Tensor) -> torch.Tensor:
        slot_logits, _ = self.encode_context(observations)
        return slot_logits


class EquivariantDraftPolicy(MaskableActorCriticPolicy):
    """
    Actor uses direct per-slot equivariant logits (nn.Identity action_net);
    Critic evaluates the permutation-invariant global team + pool context.
    """

    def _build(self, lr_schedule) -> None:
        super()._build(lr_schedule)
        self.action_net = nn.Identity()
        hidden = 128
        self.critic_head = nn.Sequential(
            nn.Linear(hidden * 2 + 1, 128),
            nn.SiLU(),
            nn.Linear(128, 64),
            nn.SiLU(),
            nn.Linear(64, 1),
        )

    def forward(self, obs: torch.Tensor, deterministic: bool = False, action_masks=None):
        slot_logits, global_ctx = self.features_extractor.encode_context(obs)
        values = self.critic_head(global_ctx)
        distribution = self._get_action_dist_from_latent(slot_logits)
        if action_masks is not None:
            distribution.apply_masking(action_masks)
        actions = distribution.get_actions(deterministic=deterministic)
        log_prob = distribution.log_prob(actions)
        return actions, values, log_prob

    def evaluate_actions(self, obs: torch.Tensor, actions: torch.Tensor, action_masks=None):
        slot_logits, global_ctx = self.features_extractor.encode_context(obs)
        values = self.critic_head(global_ctx)
        distribution = self._get_action_dist_from_latent(slot_logits)
        if action_masks is not None:
            distribution.apply_masking(action_masks)
        log_prob = distribution.log_prob(actions)
        entropy = distribution.entropy()
        return values, log_prob, entropy

    def get_distribution(self, obs: torch.Tensor, action_masks=None):
        slot_logits, _ = self.features_extractor.encode_context(obs)
        distribution = self._get_action_dist_from_latent(slot_logits)
        if action_masks is not None:
            distribution.apply_masking(action_masks)
        return distribution

    def predict_values(self, obs: torch.Tensor) -> torch.Tensor:
        _, global_ctx = self.features_extractor.encode_context(obs)
        return self.critic_head(global_ctx)
