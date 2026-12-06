# autoteambuild

Competitive **Pokémon Champions & VGC Doubles** 50-Pokémon Box team synthesizer powered by a permutation-equivariant **MaskablePPO** reinforcement learning agent and vectorized **Beam Search** optimization.

## Key Capabilities

- **50-Pokémon Box Combination Synthesizer (`6–50` Species):**
  - Populate a box of up to **50 Pokémon** (your trained in-game collection, draft league roster, or candidate pool), optionally lock `1–6` must-include picks, and synthesize the strongest 6-Pokémon combinations **strictly from your box** across archetypes, synergies, and Champions meta usage.
- **VGC-Accurate Synergy Engine (`backend/scoring.py`):**
  - Evaluates 18-type defensive matrices (including ability immunities like *Levitate*, *Earth Eater*, *Flash Fire*, *Storm Drain*, *Lightning Rod*, *Sap Sipper*, and *Well-Baked Body*), shared weakness mitigation, Fire/Water/Grass & Dragon/Fairy/Steel cores, weather setter/abuser synergy & anti-synergy, speed mode coherence, physical/special balance, Mega Stone budget, Item Clause, and empirical ladder partner co-occurrence.
- **Bidirectional Stat Spread Toggle (`32-PT` ↔ `252 EV`):**
  - Toggle seamlessly between **Pokémon Champions Stat Points (`0–32` per stat, `66` total)** and **Classic Showdown Level-50 EVs (`252 / 252 / 4`, `508` total)** across the workbench, live stat calculator, and Pokepaste/Showdown export.
- **Open-Team-Sheet Analytics & Live Set Customizer:**
  - Inspect real ladder usage `%` for moves, items, abilities, natures, and spreads via `@pkmn/dex`, swap sets live (automatically updating Mega Evolution forms, abilities, and stats), and analyze **18-Type Defensive Matrices** and **Lv.50 Speed Tiers** (*Neutral*, *Tailwind 2×*, *Trick Room*).
- **Resilient Dual Runtime:**
  - Connects to the Python FastAPI `MaskablePPO + Vectorized Beam` server when online, and automatically falls back to a built-in client-side TypeScript Beam Search engine if offline.

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4 (OKLCH design tokens), Zustand (persistent workspace & Team Vault), `@pkmn/dex`
- **Backend:** Python FastAPI, PyTorch, `sb3-contrib` (`MaskablePPO` with custom `EquivariantDraftPolicy`), Gymnasium, NumPy
- **Data:** Live usage, spreads, and partner co-occurrence from Champions Battle Data API

## Development & Cloudflare Deployment

```bash
# Local single-terminal dev server (mounts the Edge Worker at /api/* automatically!)
npm run dev

# Deploy full-stack (React SPA + Edge RL/Beam Worker) to Cloudflare Workers
npx wrangler login
npm run deploy

# Optional: Retrain MaskablePPO in Python & re-export weights to worker/modelWeights.json
./rl-env/Scripts/python.exe backend/train.py
./rl-env/Scripts/python.exe backend/export_weights.py

# Refresh Champions Battle Data dataset
npm run update-data
```
