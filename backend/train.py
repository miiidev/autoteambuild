import os
from stable_baselines3.common.vec_env import DummyVecEnv, VecMonitor, VecNormalize
from stable_baselines3.common.callbacks import CheckpointCallback
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from sb3_contrib.common.maskable.callbacks import MaskableEvalCallback

from env import PokemonTeambuildingEnv
from policy import EquivariantDraftPolicy, SlotEquivariantExtractor


def make_env():
    def _init():
        raw_env = PokemonTeambuildingEnv()
        return ActionMasker(raw_env, lambda env: env.get_action_mask())
    return _init


if __name__ == "__main__":
    BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))

    num_envs = 8
    print(f"Initializing {num_envs} Generalized VGC Draft Environments...")
    env = DummyVecEnv([make_env() for _ in range(num_envs)])
    env = VecMonitor(env)
    env = VecNormalize(env, norm_reward=True, norm_obs=False)

    eval_env = DummyVecEnv([make_env()])
    eval_env = VecMonitor(eval_env)
    eval_env = VecNormalize(eval_env, norm_reward=False, norm_obs=False, training=False)

    checkpoint_callback = CheckpointCallback(
        save_freq=20000,
        save_path=os.path.join(BACKEND_DIR, "checkpoints"),
        name_prefix="pokemon_agent",
    )
    eval_callback = MaskableEvalCallback(
        eval_env,
        best_model_save_path=os.path.join(BACKEND_DIR, "best_model"),
        log_path=os.path.join(BACKEND_DIR, "logs"),
        eval_freq=2500,
        n_eval_episodes=40,
        deterministic=True,
    )

    policy_kwargs = dict(
        features_extractor_class=SlotEquivariantExtractor,
        features_extractor_kwargs=dict(pool_size=50, hidden=128),
        net_arch=dict(pi=[], vf=[]),
    )

    print("Instantiating Permutation-Equivariant MaskablePPO Policy...")
    model = MaskablePPO(
        EquivariantDraftPolicy,
        env,
        policy_kwargs=policy_kwargs,
        verbose=1,
        n_steps=256,
        batch_size=256,
        n_epochs=8,
        gamma=1.0,
        learning_rate=3e-4,
        ent_coef=0.01,
        tensorboard_log=os.path.join(BACKEND_DIR, "tb_logs"),
    )

    total_steps = 120_000
    print(f"Training Equivariant Agent for {total_steps:,} timesteps...")
    model.learn(total_timesteps=total_steps, callback=[checkpoint_callback, eval_callback])

    fallback_path = os.path.join(BACKEND_DIR, "pokemon_agent")
    model.save(fallback_path)
    print("Training complete!")
