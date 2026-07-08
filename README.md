# autoteambuild

Pokémon VGC team builder with RL-powered optimization.

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, MUI, anime.js
- **Backend:** Python FastAPI, MaskablePPO (SB3-Contrib), Gymnasium
- **Data:** Live usage stats fetched from Champions Battle Data API

## Structure

```
autoteambuild/
├── src/               # React frontend
│   ├── components/    # UI components
│   ├── constants/     # Type colors, config
│   ├── hooks/         # Custom React hooks
│   ├── lib/           # Core logic (optimizer, evaluator, advisor)
│   └── types/         # Shared TypeScript types
├── backend/           # Python FastAPI server
│   ├── data/          # Pokémon dataset
│   ├── env.py         # RL environment (Gymnasium)
│   ├── server.py      # FastAPI optimization endpoint
│   └── train.py       # RL training script
├── scripts/           # Data pipeline scripts
└── public/            # Static assets
```

## Development

```bash
# Frontend
npm run dev

# Backend
cd backend && uvicorn server:app --reload

# Update Pokémon data
npm run update-data
```
