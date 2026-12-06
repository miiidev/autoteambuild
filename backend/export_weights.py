"""
Exports the trained EquivariantDraftPolicy weights from backend/best_model/best_model.zip
into a compact JSON file (worker/modelWeights.json) for 0ms-cold-start inference inside
Cloudflare Workers.
"""

from __future__ import annotations

import json
import os
import sys

import numpy as np
from sb3_contrib import MaskablePPO

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

import policy  # noqa: F401 - registers EquivariantDraftPolicy & SlotEquivariantExtractor


def tensor_to_rounded_list(tensor, decimals: int = 5):
    arr = tensor.detach().cpu().numpy().astype(np.float64)
    return np.round(arr, decimals).tolist()


def main() -> None:
    model_path = os.path.join(THIS_DIR, "best_model", "best_model.zip")
    fallback_path = os.path.join(THIS_DIR, "pokemon_agent.zip")
    target = model_path if os.path.exists(model_path) else fallback_path

    if not os.path.exists(target):
        raise FileNotFoundError(f"No trained model found at {model_path} or {fallback_path}")

    print(f"Loading trained MaskablePPO policy from {target}...")
    model = MaskablePPO.load(target, device="cpu")
    fe = model.policy.features_extractor

    sd = fe.state_dict()
    exported = {
        "meta": {
            "architecture": "EquivariantDraftPolicy-v2",
            "poolSize": int(fe.pool_size),
            "rawFeatDim": int(fe.raw_feat_dim),
            "inPerSlot": int(2 + fe.raw_feat_dim),
        },
        "slotEncoder": [
            {
                "w": tensor_to_rounded_list(sd["slot_encoder.0.weight"]),
                "b": tensor_to_rounded_list(sd["slot_encoder.0.bias"]),
            },
            {
                "w": tensor_to_rounded_list(sd["slot_encoder.2.weight"]),
                "b": tensor_to_rounded_list(sd["slot_encoder.2.bias"]),
            },
        ],
        "logitHead": [
            {
                "w": tensor_to_rounded_list(sd["logit_head.0.weight"]),
                "b": tensor_to_rounded_list(sd["logit_head.0.bias"]),
            },
            {
                "w": tensor_to_rounded_list(sd["logit_head.2.weight"]),
                "b": tensor_to_rounded_list(sd["logit_head.2.bias"]),
            },
            {
                "w": tensor_to_rounded_list(sd["logit_head.4.weight"]),
                "b": tensor_to_rounded_list(sd["logit_head.4.bias"]),
            },
        ],
    }

    out_dir = os.path.join(THIS_DIR, "..", "worker")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "modelWeights.json")

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(exported, f, separators=(",", ":"))

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported RL weights to {os.path.normpath(out_path)} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
