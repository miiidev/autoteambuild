import os
from stable_baselines3.common.vec_env import SubprocVecEnv, VecNormalize, DummyVecEnv
from stable_baselines3.common.callbacks import EvalCallback, CheckpointCallback
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from env import PokemonTeambuildingEnv

def make_env():
    def _init():
        raw_env = PokemonTeambuildingEnv()
        return ActionMasker(raw_env, lambda env: env.get_action_mask())
    return _init

if __name__ == "__main__":
    num_envs = 8
    print(f"Initializing {num_envs} Generalized Environments with SubprocVecEnv...")
    env = SubprocVecEnv([make_env() for _ in range(num_envs)])
    
    print("Applying Online Reward Normalization...")
    env = VecNormalize(env, norm_reward=True, norm_obs=False)

    print("Setting up Dedicated Evaluation Infrastructure...")
    eval_env = DummyVecEnv([make_env()])
    eval_env = VecNormalize(eval_env, norm_reward=False, norm_obs=False, training=False)
    
    BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))

    print("Configuring Checkpoint and Evaluation Callbacks...")
    checkpoint_callback = CheckpointCallback(
        save_freq=10000, 
        save_path=os.path.join(BACKEND_DIR, "checkpoints"), 
        name_prefix="pokemon_agent"
    )
    eval_callback = EvalCallback(
        eval_env, 
        best_model_save_path=os.path.join(BACKEND_DIR, "best_model"), 
        log_path=os.path.join(BACKEND_DIR, "logs"), 
        eval_freq=5000, 
        n_eval_episodes=20, 
        deterministic=True
    )

    print("Instantiating Maskable PPO Framework...")
    model = MaskablePPO(
        "MlpPolicy", 
        env, 
        verbose=1, 
        learning_rate=3e-4,   # Lowered to standard PPO baseline for stability
        ent_coef=0.01,        # Encourages exploratory actions over a sparse reward horizon
        tensorboard_log=os.path.join(BACKEND_DIR, "tb_logs")
    )

    print("Training Agent (Running structured episodic draft simulations)...")
    model.learn(total_timesteps=300000, callback=[checkpoint_callback, eval_callback])

    print("Saving the final fallback model...")
    model.save(os.path.join(BACKEND_DIR, "pokemon_agent"))