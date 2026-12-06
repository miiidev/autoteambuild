import os
from env import PokemonTeambuildingEnv
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from sb3_contrib.common.maskable.utils import get_action_masks


def mask_fn(env: PokemonTeambuildingEnv):
    return env.get_action_mask()


if __name__ == "__main__":
    this_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(this_dir, "best_model", "best_model.zip")

    base_env = PokemonTeambuildingEnv()
    env = ActionMasker(base_env, mask_fn)
    model = MaskablePPO.load(model_path)

    scores = []
    for ep in range(10):
        obs, _ = env.reset()
        terminated = False
        reward = 0.0
        while not terminated:
            masks = get_action_masks(env)
            action, _ = model.predict(obs, action_masks=masks, deterministic=True)
            obs, reward, terminated, _, _ = env.step(action)
        scores.append(reward)
        if ep == 0:
            chosen_slots = [i for i, v in enumerate(base_env.chosen_team) if v == 1]
            chosen_team = [base_env.pool_names[i] for i in chosen_slots]
            print("Sample Selected Team:", chosen_team)
            print("Archetype:", base_env.catalog.detect_archetype(chosen_team))
            print("Detailed Evaluation:", base_env.catalog.evaluate_team_detailed(chosen_team))

    print(f"Mean Deterministic Score across 10 random pools: {sum(scores)/len(scores):.1f}")
