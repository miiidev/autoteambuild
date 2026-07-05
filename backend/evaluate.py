import numpy as np
from env import PokemonTeambuildingEnv
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from sb3_contrib.common.maskable.utils import get_action_masks

def mask_fn(env: PokemonTeambuildingEnv):
    return env.get_action_mask()

base_env = PokemonTeambuildingEnv()
env = ActionMasker(base_env, mask_fn)

# Updated to target the top performing evaluated architecture path
model = MaskablePPO.load("./best_model/best_model")

print("\n--- Testing Trained Agent ---")
obs, info = env.reset()

print("Initial Draft Box options:")
for i, name in enumerate(env.unwrapped.pool_names):
    print(f"  [{i}] {name}")

selected_indices = []
for turn in range(6):
    action_masks = get_action_masks(env)
    action, _states = model.predict(obs, action_masks=action_masks, deterministic=True)
    obs, reward, terminated, truncated, info = env.step(action)
    selected_indices.append(int(action))

chosen_team = [env.unwrapped.pool_names[i] for i in selected_indices]
print(f"\n🚀 Agent's Selected Team: {chosen_team}")
print(f"📊 Heuristic Evaluation Reward: {reward} points")