import { useLayoutEffect, useRef } from "react";
import PokemonSprite from "./PokemonSprite";
import MoveItem from "./MoveItem";
import { parseEVsToMap } from "../lib/pokemonUtils";
import { TYPE_COLORS } from "../constants/typeColors";
import { animate, utils } from "animejs";

interface InspectorModalProps {
  selectedInspectPokemon: any;
  modalOrigin: { x: number; y: number; width: number; height: number } | null;
  isDark: boolean;
  onClose: () => void;
}

export default function InspectorModal({ selectedInspectPokemon, modalOrigin, isDark, onClose }: InspectorModalProps) {
  const modalContentRef = useRef<HTMLDivElement>(null);
  const modalScrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!selectedInspectPokemon || !modalContentRef.current) return;

    const el = modalContentRef.current;

    animate(".modal-backdrop", {
      opacity: [0, 1],
      duration: 250,
      easing: "easeOutQuad",
    });

    if (modalOrigin) {
      const finalRect = el.getBoundingClientRect();
      const originCenterX = modalOrigin.x + modalOrigin.width / 2;
      const originCenterY = modalOrigin.y + modalOrigin.height / 2;
      const finalCenterX = finalRect.left + finalRect.width / 2;
      const finalCenterY = finalRect.top + finalRect.height / 2;

      const deltaX = originCenterX - finalCenterX;
      const deltaY = originCenterY - finalCenterY;
      const scaleX = Math.max(0.05, modalOrigin.width / finalRect.width);
      const scaleY = Math.max(0.05, modalOrigin.height / finalRect.height);

      utils.set(el, {
        translateX: deltaX,
        translateY: deltaY,
        scaleX,
        scaleY,
        opacity: 0.4,
        borderRadius: "20px",
      });

      requestAnimationFrame(() => {
        animate(el, {
          translateX: 0,
          translateY: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          duration: 550,
          easing: "easeOutExpo",
        });
      });
    } else {
      utils.set(el, { scale: 0.92, opacity: 0 });
      requestAnimationFrame(() => {
        animate(el, {
          scale: 1,
          opacity: 1,
          duration: 450,
          easing: "easeOutBack",
        });
      });
    }

    let barsObserver: IntersectionObserver | null = null;
    const barsTimeout = setTimeout(() => {
      const bars = el.querySelectorAll<HTMLElement>(".stat-bar, .ev-bar");
      if (!bars.length) return;

      barsObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry, idx) => {
            if (!entry.isIntersecting) return;
            const bar = entry.target as HTMLElement;
            const targetWidth = bar.getAttribute("data-percent") || "0";
            animate(bar, {
              width: ["0%", `${targetWidth}%`],
              duration: 650,
              delay: idx * 45,
              easing: "easeOutCubic",
            });
            barsObserver?.unobserve(bar);
          });
        },
        { root: modalScrollRef.current, threshold: 0.35 }
      );

      bars.forEach((bar) => barsObserver?.observe(bar));
    }, 350);

    return () => {
      clearTimeout(barsTimeout);
      barsObserver?.disconnect();
    };
  }, [selectedInspectPokemon, modalOrigin]);

  if (!selectedInspectPokemon) return null;

  return (
    <div onClick={onClose} className="modal-backdrop fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 opacity-0 cursor-pointer">
      <div
        ref={modalContentRef}
        onClick={(e) => e.stopPropagation()}
        className={`modal-content relative rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden shadow-2xl cursor-default transition-colors duration-300 flex flex-col md:flex-row ${isDark ? "bg-slate-900 text-slate-100" : "bg-white text-slate-800"}`}
      >
        <button onClick={onClose} className={`absolute top-3 right-3 z-20 text-2xl leading-none transition-all duration-300 ease-out hover:rotate-90 hover:scale-125 ${isDark ? "text-slate-400 hover:text-white" : "text-slate-300 hover:text-slate-900"}`}>&times;</button>

        <div className="bg-slate-950 flex flex-col items-center justify-center gap-3 p-6 md:w-72 md:min-w-[18rem] shrink-0 border-b md:border-b-0 md:border-r border-slate-800 text-white">
          <PokemonSprite displayName={selectedInspectPokemon.name} className="w-36 h-36 md:w-52 md:h-52 object-contain drop-shadow-md transition-transform duration-300 ease-out hover:scale-110 hover:-rotate-3" />
          <h2 className="text-xl font-black tracking-tight text-center">{selectedInspectPokemon.name}</h2>
          <div className="flex gap-1.5 flex-wrap justify-center">
            {selectedInspectPokemon.types?.map((type: string) => {
              const formattedType = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
              const t = TYPE_COLORS[formattedType] || TYPE_COLORS.Normal;
              return (
                <span key={type} className={`${t.bg} ${t.border} text-white text-[9px] font-black px-2 py-0.5 rounded-full border shadow-sm flex items-center gap-1 cursor-default transition-all duration-200 ease-out hover:scale-125 hover:shadow-md hover:-translate-y-0.5`}>
                  <img src={t.icon} alt={formattedType} className="w-2.5 h-2.5 drop-shadow-sm brightness-0 invert" />
                  {formattedType}
                </span>
              );
            })}
          </div>
        </div>

        <div ref={modalScrollRef} className="flex-1 min-w-0 overflow-y-auto p-6">
          {selectedInspectPokemon.build ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div>
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Equipment Parameters</h4>
                  <div className={`rounded-xl p-3 border text-xs font-semibold ${isDark ? "bg-slate-950 border-slate-800 text-slate-300" : "bg-slate-50 border-slate-100 text-slate-700"}`}>
                    <div className={`flex justify-between border-b pb-1.5 mb-1.5 px-1.5 -mx-1.5 rounded-md cursor-default transition-all duration-200 hover:translate-x-0.5 ${isDark ? "border-slate-800 hover:bg-slate-900" : "border-slate-100 hover:bg-white"}`}><span className="text-slate-400">Held Item</span><span>{selectedInspectPokemon.build.item}</span></div>
                    <div className={`flex justify-between border-b pb-1.5 mb-1.5 px-1.5 -mx-1.5 rounded-md cursor-default transition-all duration-200 hover:translate-x-0.5 ${isDark ? "border-slate-800 hover:bg-slate-900" : "border-slate-100 hover:bg-white"}`}><span className="text-slate-400">Ability</span><span className="capitalize">{selectedInspectPokemon.build.ability.replace("-", " ")}</span></div>
                    <div className={`flex justify-between px-1.5 -mx-1.5 rounded-md cursor-default transition-all duration-200 hover:translate-x-0.5 ${isDark ? "hover:bg-slate-900" : "hover:bg-white"}`}><span className="text-slate-400">Nature</span><span>{selectedInspectPokemon.build.nature}</span></div>
                  </div>
                </div>
                <div>
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Moveset</h4>
                  <div className="grid grid-cols-1 gap-1.5 rounded">
                    {selectedInspectPokemon.build.moves.map((moveName: string, i: number) => <MoveItem key={i} moveName={moveName} isDark={isDark} />)}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Base Stats & EV Allocation</h4>
                  <div className={`rounded-xl p-4 border space-y-3 ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-100"}`}>
                    {(() => {
                      const evMap = parseEVsToMap(selectedInspectPokemon.build.evs);
                      return selectedInspectPokemon.stats?.map((stat: any) => {
                        const fillPercentage = Math.min(100, (stat.base_stat / 255) * 100);
                        const evVal = evMap[stat.name] || 0;
                        const evPercentage = Math.min(100, (evVal / 32) * 100);
                        const statLabels: Record<string, string> = { hp: "HP", attack: "ATK", defense: "DEF", "special-attack": "SPA", "special-defense": "SPD", speed: "SPE" };

                        return (
                          <div key={stat.name} className={`flex items-center text-[11px] font-mono gap-3 rounded-lg px-1.5 py-1 -mx-1.5 cursor-default transition-all duration-200 ease-out hover:scale-[1.02] ${isDark ? "hover:bg-slate-900" : "hover:bg-white hover:shadow-sm"}`}>
                            <span className="w-5 text-slate-400 shrink-0">{statLabels[stat.name] || stat.name}</span>
                            <span className={`w-8 text-right font-bold shrink-0 ${isDark ? "text-slate-200" : "text-slate-700"}`}>{stat.base_stat}</span>

                            <div className="flex-1 flex flex-col gap-0.5">
                              <div className={`w-full h-1.5 rounded-full overflow-hidden shadow-inner ${isDark ? "bg-slate-800" : "bg-slate-200"}`}>
                                <div
                                  className={`stat-bar h-full rounded-full ${stat.base_stat >= 100 ? 'bg-emerald-500' : stat.base_stat >= 70 ? 'bg-amber-400' : 'bg-rose-400'}`}
                                  style={{ width: "0%" }}
                                  data-percent={fillPercentage}
                                ></div>
                              </div>
                              <div className={`w-full h-1 rounded-full overflow-hidden shadow-inner ${isDark ? "bg-slate-800/40" : "bg-slate-200"}`}>
                                <div
                                  className={`ev-bar h-full rounded-full ${evVal >= 32 ? 'bg-gradient-to-r from-indigo-500 to-purple-500' : 'bg-indigo-500'}`}
                                  style={{ width: "0%" }}
                                  data-percent={evPercentage}
                                ></div>
                              </div>
                            </div>

                            <span className={`w-10 text-right font-bold shrink-0 ${evVal > 0 ? (isDark ? "text-indigo-400" : "text-indigo-600") : "text-slate-400/30"}`}>
                              {evVal > 0 ? `+${evVal}` : "—"}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`p-12 text-center text-xs border border-dashed rounded-xl ${isDark ? "bg-slate-950 border-slate-800 text-slate-500" : "bg-slate-50 border-slate-200 text-slate-400"}`}>
              No detailed competitive build data available for this placeholder.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
