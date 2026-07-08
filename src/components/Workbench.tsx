import PokemonSprite from "./PokemonSprite";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import LockOpenRoundedIcon from "@mui/icons-material/LockOpenRounded";

interface WorkbenchProps {
  sandboxBox: string[];
  lockedPokemon: string[];
  isDark: boolean;
  onRemove: (name: string) => void;
  onToggleLock: (name: string) => void;
}

export default function Workbench({ sandboxBox, lockedPokemon, isDark, onRemove, onToggleLock }: WorkbenchProps) {
  return (
    <div className={`border rounded-2xl p-5 shadow-sm flex flex-col h-[500px] lg:h-full overflow-hidden transition-colors duration-300 ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}>
      <h2 className={`text-sm font-black tracking-wider uppercase flex items-center gap-2 shrink-0 ${isDark ? "text-slate-200" : "text-slate-900"}`}>
        Workbench ({sandboxBox.length}/50)
      </h2>
      <p className={`text-[10px] font-semibold mb-4 mt-1 flex items-center gap-1 shrink-0 ${lockedPokemon.length > 0 ? (isDark ? "text-amber-400" : "text-amber-600") : (isDark ? "text-slate-600" : "text-slate-400")}`}>
        <LockRoundedIcon sx={{ fontSize: 12 }} />
        {lockedPokemon.length}/6 locked · locked Pokémon are guaranteed a spot on every suggested team
      </p>

      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-2.5 flex-1 content-start overflow-y-auto pr-1 pb-2 custom-scrollbar">
        {Array.from({ length: 50 }).map((_, i) => {
          const pokemonName = sandboxBox[i];
          const isLocked = !!pokemonName && lockedPokemon.includes(pokemonName);
          return (
            <div
              key={i}
              onClick={() => pokemonName && onRemove(pokemonName)}
              className={`relative h-24 rounded-xl border-2 flex items-center justify-center transition-all duration-200 ${pokemonName ? (isLocked ? (isDark ? "bg-slate-950 border-amber-500 ring-2 ring-amber-500/30 cursor-pointer hover:bg-red-950/40 hover:border-red-500 shadow-sm group" : "bg-amber-50 border-amber-400 ring-2 ring-amber-300/50 cursor-pointer hover:bg-red-50 hover:border-red-400 shadow-sm group") : (isDark ? "bg-slate-950 border-indigo-500 cursor-pointer hover:bg-red-950/40 hover:border-red-500 shadow-sm group" : "bg-slate-50 border-indigo-400 cursor-pointer hover:bg-red-50 hover:border-red-400 shadow-sm group")) : (isDark ? "bg-slate-950/40 border-dashed border-slate-800" : "bg-slate-50/50 border-dashed border-slate-200")}`}
            >
              {pokemonName ? (
                <>
                  <button
                    onClick={(e) => { e.stopPropagation(); onToggleLock(pokemonName); }}
                    title={isLocked ? "Unlock this Pokémon" : "Lock this Pokémon into every suggested team"}
                    className={`absolute top-1 left-1 z-30 w-5 h-5 rounded-full flex items-center justify-center transition-colors duration-200 ${isLocked ? "bg-amber-500 text-white" : (isDark ? "bg-slate-900/80 text-slate-500 hover:text-amber-400" : "bg-white/90 text-slate-400 hover:text-amber-500")}`}
                  >
                    {isLocked ? <LockRoundedIcon sx={{ fontSize: 12 }} /> : <LockOpenRoundedIcon sx={{ fontSize: 12 }} />}
                  </button>
                  <PokemonSprite displayName={pokemonName} className="max-h-14 z-10 pointer-events-none group-hover:scale-90 transition-transform" />
                  <div className="absolute inset-0 bg-red-500/90 rounded-lg opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity duration-200 z-20">
                    <span className="text-white font-extrabold text-[10px] tracking-wider">REMOVE</span>
                  </div>
                  <span className={`absolute bottom-1 w-full text-center text-[10px] font-bold truncate px-1 ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                    {pokemonName}
                  </span>
                </>
              ) : (
                <span className={`text-xl font-black ${isDark ? "text-slate-800" : "text-slate-200"}`}>?</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
