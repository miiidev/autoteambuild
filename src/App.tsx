import { useState, useEffect, useRef } from "react";
import PokemonGrid from "./components/PokemonGrid";
import Navbar from "./components/Navbar";
import Workbench from "./components/Workbench";
import StrategyCard from "./components/StrategyCard";
import InspectorModal from "./components/InspectorModal";
import { animate, stagger } from "animejs";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import { useTheme } from "./hooks/useTheme";
import { useTeamBuilder } from "./hooks/useTeamBuilder";

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const {
    sandboxBox, lockedPokemon, optimizedStrategies, isOptimizing, errorMessage,
    handleAddPokemon, handleRemovePokemon, handleToggleLock, handleClearBox,
    handleRunOptimization, exportShowdownText,
  } = useTeamBuilder();

  const [selectedInspectPokemon, setSelectedInspectPokemon] = useState<any | null>(null);
  const [modalOrigin, setModalOrigin] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [isNavbarVisible, setIsNavbarVisible] = useState(true);

  const navbarRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);
  const appContainerRef = useRef<HTMLDivElement>(null);
  const themeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (appContainerRef.current) {
      animate(appContainerRef.current, {
        backgroundColor: isDark ? "#020617" : "#f8fafc",
        color: isDark ? "#f1f5f9" : "#1e293b",
        duration: 600,
        easing: "easeInOutSine",
      });
    }
  }, [isDark]);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY < 10) {
        setIsNavbarVisible(true);
      } else if (currentScrollY > lastScrollY.current) {
        setIsNavbarVisible(false);
      } else {
        setIsNavbarVisible(true);
      }
      lastScrollY.current = currentScrollY;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (optimizedStrategies.length > 0 && !isOptimizing) {
      setTimeout(() => {
        animate(".strategy-card", {
          opacity: [0, 1],
          translateY: [24, 0],
          scale: [0.98, 1],
          delay: stagger(120),
          duration: 500,
          easing: "easeOutCubic",
        });
      }, 50);
    }
  }, [optimizedStrategies, isOptimizing]);

  const handleInspectPokemon = (member: any, e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setModalOrigin({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
    setSelectedInspectPokemon(member);
  };

  const closeInspectModal = () => {
    animate(".modal-backdrop", {
      opacity: 0,
      duration: 300,
      easing: "easeInQuad",
    });
    setSelectedInspectPokemon(null);
    setModalOrigin(null);
  };

  const handleRunWithScroll = async () => {
    if (sandboxBox.length < 6) {
      handleRunOptimization();
      return;
    }
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => handleRunOptimization(), 600);
    }, 50);
  };

  return (
    <div ref={appContainerRef} className="min-h-screen font-sans">
      <Navbar
        isDark={isDark}
        toggleTheme={toggleTheme}
        navbarRef={navbarRef}
        isNavbarVisible={isNavbarVisible}
        themeButtonRef={themeButtonRef}
      />

      <div className="max-w-7xl mx-auto mt-6 p-4 sm:p-6 space-y-6">

        <div ref={resultsRef} className={`rounded-3xl p-6 sm:p-8 border shadow-inner scroll-mt-24 transition-colors duration-300 flex flex-col max-h-[800px] ${isDark ? "bg-slate-900/40 border-slate-800" : "bg-slate-100/50 border-slate-200"}`}>
          <h2 className={`text-xl font-black mb-6 flex items-center gap-2 shrink-0 ${isDark ? "text-white" : "text-slate-900"}`}>
            Meta Draft Analysis
          </h2>

          <div className="flex-1 max-h-[620px] overflow-y-auto pr-2 custom-scrollbar">
            {isOptimizing ? (
              <div className={`border rounded-2xl p-8 shadow-sm flex flex-col items-center justify-center min-h-[350px] space-y-6 animate-pulse ${isDark ? "bg-slate-950 border-indigo-900/50" : "bg-white border-indigo-100"}`}>
                <div className="relative w-16 h-16 flex items-center justify-center">
                  <div className={`absolute inset-0 border-4 rounded-full ${isDark ? "border-indigo-950" : "border-indigo-100"}`}></div>
                  <div className="absolute inset-0 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <SettingsRoundedIcon className="animate-bounce" sx={{ fontSize: 24, color: isDark ? "#818cf8" : "#4f46e5" }} />
                </div>
                <div className="text-center space-y-2">
                  <h3 className={`text-sm font-black tracking-wider uppercase ${isDark ? "text-slate-200" : "text-slate-900"}`}>Executing Beam Search Matrix</h3>
                  <p className={`text-xs max-w-md leading-relaxed ${isDark ? "text-slate-400" : "text-slate-500"}`}>Evaluating dynamic ability counters, mapping defensive type coverage weights, and optimizing active synergy configurations...</p>
                </div>
                <div className={`w-64 h-1.5 rounded-full overflow-hidden ${isDark ? "bg-slate-800" : "bg-slate-100"}`}>
                  <div className="bg-indigo-600 h-full w-2/3 rounded-full animate-[loading_1.5s_ease-in-out_infinite]"></div>
                </div>
              </div>
            ) : optimizedStrategies.length > 0 ? (
              <div className="space-y-6">
                {optimizedStrategies.map((strategy, index) => (
                  <StrategyCard
                    key={`${strategy.archetype}-${index}`}
                    strategy={strategy}
                    index={index}
                    isDark={isDark}
                    onInspect={handleInspectPokemon}
                    onExport={exportShowdownText}
                  />
                ))}
              </div>
            ) : (
              <div className={`border rounded-2xl p-8 shadow-sm flex flex-col items-center justify-center min-h-[250px] border-dashed transition-all duration-300 ${isDark ? "bg-slate-900/30 border-slate-800" : "bg-slate-50/50 border-slate-200"}`}>
                <HourglassEmptyRoundedIcon className="hover:animate-pulse cursor-default transition-all duration-300" sx={{ fontSize: 36, opacity: 0.6, mb: 1, color: isDark ? "#64748b" : "#94a3b8" }} />
                <h3 className={`text-sm font-bold tracking-wider uppercase mb-1 ${isDark ? "text-slate-500" : "text-slate-400"}`}>Awaiting Sandbox Data</h3>
                <p className={`text-xs max-w-sm text-center leading-relaxed ${isDark ? "text-slate-600" : "text-slate-500"}`}>Select at least 6 Pokémon in your workbench and click "Start Build" to generate synergy analysis and meta team cores.</p>
              </div>
            )}
          </div>

          <div className={`mt-6 pt-6 flex items-center justify-end gap-3 border-t shrink-0 ${isDark ? "border-slate-800/80" : "border-slate-200"}`}>
            <button
              onClick={handleClearBox}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 border ${isDark ? "bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700" : "bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200"}`}
            >
              Clear Workbench
            </button>
            <button
              onClick={handleRunWithScroll}
              disabled={isOptimizing || sandboxBox.length < 6}
              className={`px-5 py-2 rounded-xl text-xs font-bold shadow-sm transition-all duration-200 ${isOptimizing || sandboxBox.length < 6 ? (isDark ? "bg-slate-800 text-slate-600 border border-slate-700 cursor-not-allowed shadow-none" : "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none") : "bg-indigo-600 hover:bg-indigo-500 text-white hover:shadow-lg hover:shadow-indigo-500/20"}`}
            >
              {isOptimizing ? "Running Optimization..." : "Start Build"}
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className={`border-l-4 p-4 rounded-xl shadow-sm font-medium text-sm ${isDark ? "bg-red-950/40 border-red-500 text-red-300" : "bg-red-50 border-red-500 text-red-700"}`}>
            {errorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:h-[620px]">
          <div className={`lg:col-span-2 h-[500px] lg:h-full rounded-2xl border shadow-sm overflow-hidden flex flex-col transition-colors duration-300 ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}>
            <PokemonGrid onSelect={handleAddPokemon} isDark={isDark} />
          </div>

          <Workbench
            sandboxBox={sandboxBox}
            lockedPokemon={lockedPokemon}
            isDark={isDark}
            onRemove={handleRemovePokemon}
            onToggleLock={handleToggleLock}
          />
        </div>

      </div>

      <InspectorModal
        selectedInspectPokemon={selectedInspectPokemon}
        modalOrigin={modalOrigin}
        isDark={isDark}
        onClose={closeInspectModal}
      />
    </div>
  );
}
