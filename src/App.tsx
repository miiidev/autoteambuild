import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import Navbar from "./components/Navbar";
import Workbench from "./components/Workbench";
import PokemonGrid from "./components/PokemonGrid";
import StrategyCard from "./components/StrategyCard";
import InspectorModal from "./components/InspectorModal";
import ImportVaultDrawer from "./components/ImportVaultDrawer";
import ToastViewport from "./components/ToastViewport";
import PokemonSprite from "./components/PokemonSprite";
import { RollingNumber } from "./components/ui/MotionPrimitives";
import { useTheme } from "./hooks/useTheme";
import { useTeamStore } from "./store/useTeamStore";

export default function App() {
  const { isDark, toggleTheme } = useTheme();

  const sandboxBox = useTeamStore((s) => s.sandboxBox);
  const strategies = useTeamStore((s) => s.strategies);
  const activeStrategyIdx = useTeamStore((s) => s.activeStrategyIdx);
  const setActiveStrategyIdx = useTeamStore((s) => s.setActiveStrategyIdx);
  const isOptimizing = useTeamStore((s) => s.isOptimizing);
  const runOptimization = useTeamStore((s) => s.runOptimization);
  const refreshBackendHealth = useTeamStore((s) => s.refreshBackendHealth);

  const [inspectMemberIdx, setInspectMemberIdx] = useState<number | null>(null);
  const [openDrawer, setOpenDrawer] = useState<"import" | "vault" | null>(null);
  const [archetypeFilter, setArchetypeFilter] = useState<string>("All");
  const [slideDir, setSlideDir] = useState<"right" | "left">("right");

  const resultsStageRef = useRef<HTMLDivElement>(null);
  const boxSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    refreshBackendHealth();
  }, [refreshBackendHealth]);

  const handleRunSynthesize = useCallback(async () => {
    setArchetypeFilter("All");
    const ok = await runOptimization();
    if (ok) {
      window.setTimeout(() => {
        resultsStageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }, [runOptimization]);

  const handleSelectCombination = useCallback(
    (nextIdx: number) => {
      if (nextIdx === activeStrategyIdx || nextIdx < 0 || nextIdx >= strategies.length) return;
      setSlideDir(nextIdx > activeStrategyIdx ? "right" : "left");
      setActiveStrategyIdx(nextIdx);
    },
    [activeStrategyIdx, strategies.length, setActiveStrategyIdx]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+Enter to synthesize, Left/Right arrows to step combinations
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (!isOptimizing) handleRunSynthesize();
        return;
      }
      if (inspectMemberIdx !== null || openDrawer !== null) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (strategies.length > 1) {
        if (e.key === "ArrowRight") {
          handleSelectCombination(Math.min(strategies.length - 1, activeStrategyIdx + 1));
        } else if (e.key === "ArrowLeft") {
          handleSelectCombination(Math.max(0, activeStrategyIdx - 1));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isOptimizing,
    handleRunSynthesize,
    inspectMemberIdx,
    openDrawer,
    strategies.length,
    activeStrategyIdx,
    handleSelectCombination,
  ]);

  const archetypeGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of strategies) {
      counts.set(s.archetype, (counts.get(s.archetype) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [strategies]);

  const effectiveArchetypeFilter = useMemo(() => {
    if (archetypeFilter === "All") return "All";
    return archetypeGroups.some(([a]) => a === archetypeFilter) ? archetypeFilter : "All";
  }, [archetypeFilter, archetypeGroups]);

  const filteredStrategies = useMemo(() => {
    return strategies
      .map((strat, originalIdx) => ({ strat, originalIdx }))
      .filter(
        ({ strat }) =>
          effectiveArchetypeFilter === "All" || strat.archetype === effectiveArchetypeFilter
      );
  }, [strategies, effectiveArchetypeFilter]);

  const activeStrategy = strategies[activeStrategyIdx] || strategies[0] || null;
  const inspectedMember =
    activeStrategy && inspectMemberIdx !== null
      ? activeStrategy.team[inspectMemberIdx] || null
      : null;

  return (
    <div className="min-h-[100dvh] telemetry-surface flex flex-col pb-16 lg:pb-0">
      <Navbar
        isDark={isDark}
        toggleTheme={toggleTheme}
        onOpenImport={() => setOpenDrawer("import")}
        onOpenVault={() => setOpenDrawer("vault")}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-6">
        {/* Primary Workspace: Roster Index (Left) + 50-Slot Box (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7">
            <PokemonGrid />
          </div>
          <div ref={boxSectionRef} className="lg:col-span-5 scroll-mt-20">
            <Workbench onRunSynthesize={handleRunSynthesize} />
          </div>
        </div>

        {/* Synthesized 6-Pokémon Combinations Stage */}
        <section ref={resultsStageRef} className="space-y-3 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ink-primary)]">
                Suggested 6-Pokémon Combinations
              </h2>
              {activeStrategy?.meta && (
                <p className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  Synthesized strictly from your {activeStrategy.meta.poolSize}-Pokémon box
                  {activeStrategy.meta.totalCombinations
                    ? ` (${activeStrategy.meta.totalCombinations.toLocaleString()} combinations evaluated)`
                    : ""}
                </p>
              )}
            </div>

            {strategies.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeStrategyIdx <= 0}
                  onClick={() => handleSelectCombination(activeStrategyIdx - 1)}
                  aria-label="Previous combination"
                  title="Previous combination (Left Arrow)"
                  className="t-press w-8 h-8 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)]"
                >
                  <ChevronLeftRoundedIcon sx={{ fontSize: 18 }} />
                </button>
                <span className="font-mono text-xs text-[var(--ink-secondary)] px-1.5 tabular-nums">
                  {activeStrategyIdx + 1} / {strategies.length}
                </span>
                <button
                  type="button"
                  disabled={activeStrategyIdx >= strategies.length - 1}
                  onClick={() => handleSelectCombination(activeStrategyIdx + 1)}
                  aria-label="Next combination"
                  title="Next combination (Right Arrow)"
                  className="t-press w-8 h-8 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)]"
                >
                  <ChevronRightRoundedIcon sx={{ fontSize: 18 }} />
                </button>
              </div>
            )}
          </div>

          {isOptimizing ? (
            /* Structured Skeleton Matching Exact Final Stage Shape */
            <div className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] overflow-hidden">
              <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-5 w-56 rounded skeleton-shimmer" />
                  <div className="h-3.5 w-80 max-w-full rounded skeleton-shimmer" />
                </div>
                <div className="h-8 w-40 rounded-lg skeleton-shimmer shrink-0" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--border-subtle)] border-b border-[var(--border-subtle)]">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="bg-[var(--bg-panel)] p-3.5 space-y-2">
                    <div className="h-3 w-24 rounded skeleton-shimmer" />
                    <div className="h-1.5 w-full rounded-full skeleton-shimmer" />
                  </div>
                ))}
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-lg p-3.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-13 h-13 rounded-lg skeleton-shimmer shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-4 w-28 rounded skeleton-shimmer" />
                        <div className="h-3 w-36 rounded skeleton-shimmer" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Array.from({ length: 4 }).map((__, m) => (
                        <div key={m} className="h-6 rounded skeleton-shimmer" />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeStrategy ? (
            <>
              {/* Ranked Combination Switcher + Archetype Filter Strip */}
              <div className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-[var(--shadow-panel)] p-3 space-y-2.5">
                {archetypeGroups.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 thin-scroll">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)] mr-1 shrink-0">
                      Archetypes:
                    </span>
                    <button
                      type="button"
                      onClick={() => setArchetypeFilter("All")}
                      className={`t-press px-2.5 py-1 rounded-md text-[11px] font-semibold border shrink-0 ${
                        effectiveArchetypeFilter === "All"
                          ? "bg-[var(--ink-primary)] text-[var(--bg-panel)] border-[var(--ink-primary)]"
                          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      All ({strategies.length})
                    </button>
                    {archetypeGroups.map(([arch, count]) => {
                      const selected = effectiveArchetypeFilter === arch;
                      return (
                        <button
                          key={arch}
                          type="button"
                          onClick={() => {
                            setArchetypeFilter(arch);
                            const firstIdx = strategies.findIndex((s) => s.archetype === arch);
                            if (firstIdx >= 0) handleSelectCombination(firstIdx);
                          }}
                          className={`t-press px-2.5 py-1 rounded-md text-[11px] font-semibold border shrink-0 whitespace-nowrap ${
                            selected
                              ? "bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]"
                              : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {arch} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-stretch gap-2 overflow-x-auto pb-1 thin-scroll">
                  {filteredStrategies.map(({ strat, originalIdx }) => {
                    const active = originalIdx === activeStrategyIdx;
                    return (
                      <button
                        key={`${strat.archetype}-${originalIdx}`}
                        type="button"
                        onClick={() => handleSelectCombination(originalIdx)}
                        className={`t-card shrink-0 w-54 p-2.5 rounded-lg border text-left flex flex-col justify-between gap-2 ${
                          active
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-subtle)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[var(--ink-primary)] truncate">
                            #{originalIdx + 1} {strat.archetype}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-[var(--accent)] tabular-nums shrink-0">
                            {strat.score.toFixed(0)}
                          </span>
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {strat.team.map((m) => (
                            <div
                              key={m.name}
                              className="h-7 rounded bg-[var(--bg-subtle)] flex items-center justify-center"
                            >
                              <PokemonSprite
                                displayName={m.activeForm || m.name}
                                className="max-h-6 max-w-6 object-contain"
                              />
                            </div>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Combination Open-Team-Sheet & Analytics Stage */}
              <StrategyCard
                strategy={activeStrategy}
                strategyIndex={activeStrategyIdx}
                direction={slideDir}
                onInspectMember={(mIdx) => setInspectMemberIdx(mIdx)}
              />
            </>
          ) : (
            /* Welcoming Empty State Guided Around 6..50 Box Flow */
            <div className="rounded-xl bg-[var(--bg-panel)] border border-dashed border-[var(--border-subtle)] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {sandboxBox.length < 6
                  ? `Select ${6 - sandboxBox.length} more Pokémon into your 50-slot Box above to unlock synthesis`
                  : `Your ${sandboxBox.length}-Pokémon Box is ready for combination synthesis`}
              </p>
              <p className="text-xs text-[var(--ink-muted)] max-w-xl mx-auto leading-relaxed">
                Press <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10px]">/</kbd> to filter the roster, drop 6 to 50 Pokémon into your Box, then click "Find Best Combinations" (or press <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10px]">Ctrl+Enter</kbd>) to rank synergistic meta lineups built strictly from your collection.
              </p>
            </div>
          )}
        </section>
      </main>

      {/* Mobile Floating Bottom Bar: Always keeps Box progress & Synthesize within thumb reach */}
      {sandboxBox.length > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-[var(--z-mobile-dock)] border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]/95 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => boxSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <div className="flex items-center -space-x-1.5 shrink-0">
              {sandboxBox.slice(0, 4).map((name) => (
                <div
                  key={name}
                  className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center"
                >
                  <PokemonSprite displayName={name} className="w-5 h-5 object-contain" />
                </div>
              ))}
            </div>
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                Box <RollingNumber value={sandboxBox.length} />/50
              </div>
              <div className="text-[10px] text-[var(--ink-muted)] truncate">
                {sandboxBox.length < 6 ? `Need ${6 - sandboxBox.length} more` : "Tap to review box"}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={isOptimizing || sandboxBox.length < 6}
            onClick={handleRunSynthesize}
            className={`t-press inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 ${
              isOptimizing || sandboxBox.length < 6
                ? "bg-[var(--bg-elevated)] text-[var(--ink-muted)] border border-[var(--border-subtle)]"
                : "bg-[var(--accent)] text-[var(--accent-ink)]"
            }`}
          >
            <BoltRoundedIcon sx={{ fontSize: 15 }} />
            <span>{isOptimizing ? "Searching..." : "Synthesize"}</span>
          </button>
        </div>
      )}

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]/60 py-3.5 px-4 sm:px-6 mt-6">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
          <span>autoteambuild · 50-Pokémon Box Synergy & Meta Synthesizer</span>
          <span className="font-mono">
            Champions Battle Data · @pkmn/dex · Equivariant MaskablePPO + Vectorized Beam
          </span>
        </div>
      </footer>

      {/* Slide-Over Set Customizer */}
      <InspectorModal
        strategyIdx={activeStrategyIdx}
        memberIdx={inspectMemberIdx}
        member={inspectedMember}
        onClose={() => setInspectMemberIdx(null)}
      />

      {/* Import Box / Saved Vault Slide-Over */}
      <ImportVaultDrawer
        openDrawer={openDrawer}
        onClose={() => setOpenDrawer(null)}
      />

      {/* Non-Intrusive Toast Stack */}
      <ToastViewport />
    </div>
  );
}
