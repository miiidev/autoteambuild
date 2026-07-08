import { useState, useEffect } from "react";
import { TYPE_COLORS } from "../constants/typeColors";

const loadMoveCache = () => {
  try {
    const saved = localStorage.getItem("vgc-move-cache");
    return saved ? new Map<string, string>(JSON.parse(saved)) : new Map<string, string>();
  } catch {
    return new Map<string, string>();
  }
};

const moveTypeCache = loadMoveCache();

interface MoveItemProps {
  moveName: string;
  isDark: boolean;
}

export default function MoveItem({ moveName, isDark }: MoveItemProps) {
  const [moveType, setMoveType] = useState<string>("Normal");

  useEffect(() => {
    const cleanName = moveName.toLowerCase().replace(/[\s_]+/g, "-");
    if (moveTypeCache.has(cleanName)) {
      setMoveType(moveTypeCache.get(cleanName)!);
      return;
    }
    fetch(`https://pokeapi.co/api/v2/move/${cleanName}`)
      .then((res) => {
        if (!res.ok) throw new Error("Move not found");
        return res.json();
      })
      .then((data) => {
        const type = data.type.name;
        const formattedType = type.charAt(0).toUpperCase() + type.slice(1);
        moveTypeCache.set(cleanName, formattedType);
        
        // Persist back to localStorage to optimize future loads
        try {
          localStorage.setItem("vgc-move-cache", JSON.stringify(Array.from(moveTypeCache.entries())));
        } catch (e) {
          console.warn("Failed to write move cache to localStorage", e);
        }

        setMoveType(formattedType);
      })
      .catch(() => {
        console.warn(`Could not fetch type for move: ${moveName}`);
      });
  }, [moveName]);

  const style = TYPE_COLORS[moveType] || TYPE_COLORS["Normal"];

  return (
    <div className={`flex items-center gap-3 pl-1.5 pr-4 py-1.5 rounded-full border shadow-sm cursor-default transition-all duration-200 ease-out hover:scale-[1.03] hover:shadow-md hover:-translate-y-0.5 ${isDark ? "bg-slate-800 border-slate-700 hover:border-indigo-500" : "bg-white border-slate-200 hover:border-indigo-400"}`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${style.bg} shadow-sm transition-transform duration-200 group-hover:scale-110`}>
        <img src={style.icon} alt={moveType} className="w-4 h-4 drop-shadow-sm brightness-0 invert" />
      </div>
      <span className={`font-bold text-sm capitalize ${isDark ? "text-slate-200" : "text-gray-800"}`}>
        {moveName.replace(/-/g, " ")}
      </span>
    </div>
  );
}
