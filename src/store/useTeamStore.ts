import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OptimizedTeamResult, SavedTeam } from "../types/api";
import type { PokemonBuild, SpreadFormat } from "../types/pokemon";
import { buildMemberFromCatalog, getCatalogEntry } from "../lib/dex";
import { formatShowdownTeam, parseImportedPokemonNames } from "../lib/pokemonUtils";
import { evaluateTeamDetailedClient } from "../lib/teamEvaluator";
import { checkBackendHealth, optimizeTeam, type BackendHealth } from "../lib/teamOptimizer";

export type ToastItem = {
  id: string;
  tone: "success" | "info" | "warning" | "error";
  message: string;
};

interface TeamStoreState {
  spreadFormat: SpreadFormat;
  includeTeraOnExport: boolean;
  sandboxBox: string[];
  lockedPokemon: string[];
  strategies: OptimizedTeamResult[];
  activeStrategyIdx: number;
  savedTeams: SavedTeam[];
  isOptimizing: boolean;
  backendHealth: BackendHealth;
  toasts: ToastItem[];

  // Actions
  setSpreadFormat: (format: SpreadFormat) => void;
  setIncludeTeraOnExport: (val: boolean) => void;
  setActiveStrategyIdx: (idx: number) => void;

  pushToast: (tone: ToastItem["tone"], message: string) => void;
  dismissToast: (id: string) => void;
  refreshBackendHealth: () => Promise<void>;

  toggleBoxPokemon: (name: string) => void;
  removePokemon: (name: string) => void;
  toggleLock: (name: string) => void;
  loadPoolPreset: (names: string[], label: string) => void;
  importBoxFromText: (rawText: string, append?: boolean) => { count: number; unmatched: string[] };
  clearBox: () => void;

  runOptimization: () => Promise<boolean>;
  updateMemberBuild: (strategyIdx: number, memberIdx: number, patch: Partial<PokemonBuild>) => void;
  copyTeamToClipboard: (strategy: OptimizedTeamResult) => Promise<void>;

  saveStrategy: (strategy: OptimizedTeamResult, customLabel?: string) => void;
  deleteSavedTeam: (id: string) => void;
  loadSavedTeamIntoStage: (saved: SavedTeam) => void;
}

export const useTeamStore = create<TeamStoreState>()(
  persist(
    (set, get) => ({
      spreadFormat: "champions",
      includeTeraOnExport: false,
      sandboxBox: [],
      lockedPokemon: [],
      strategies: [],
      activeStrategyIdx: 0,
      savedTeams: [],
      isOptimizing: false,
      backendHealth: { online: false, rlModelLoaded: false, rosterCount: 235 },
      toasts: [],

      setSpreadFormat: (spreadFormat) => set({ spreadFormat }),
      setIncludeTeraOnExport: (includeTeraOnExport) => set({ includeTeraOnExport }),
      setActiveStrategyIdx: (activeStrategyIdx) => set({ activeStrategyIdx }),

      pushToast: (tone, message) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({ toasts: [...s.toasts.slice(-3), { id, tone, message }] }));
        setTimeout(() => {
          set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
        }, 3600);
      },

      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      refreshBackendHealth: async () => {
        const health = await checkBackendHealth();
        set({ backendHealth: health });
      },

      toggleBoxPokemon: (name) => {
        const { sandboxBox, lockedPokemon, pushToast } = get();
        if (!getCatalogEntry(name)) return;

        if (sandboxBox.includes(name)) {
          set({
            sandboxBox: sandboxBox.filter((n) => n !== name),
            lockedPokemon: lockedPokemon.filter((n) => n !== name),
          });
          return;
        }
        if (sandboxBox.length >= 50) {
          pushToast("warning", "Your box is full (50 Pokémon maximum). Remove one to make room.");
          return;
        }
        set({ sandboxBox: [...sandboxBox, name] });
      },

      removePokemon: (name) => {
        set((s) => ({
          sandboxBox: s.sandboxBox.filter((p) => p !== name),
          lockedPokemon: s.lockedPokemon.filter((p) => p !== name),
        }));
      },

      toggleLock: (name) => {
        const { lockedPokemon, sandboxBox, pushToast } = get();
        if (!sandboxBox.includes(name)) return;
        if (lockedPokemon.includes(name)) {
          set({ lockedPokemon: lockedPokemon.filter((n) => n !== name) });
          return;
        }
        if (lockedPokemon.length >= 6) {
          pushToast("warning", "You can lock up to 6 Pokémon per team.");
          return;
        }
        set({ lockedPokemon: [...lockedPokemon, name] });
      },

      loadPoolPreset: (names, label) => {
        const { lockedPokemon, pushToast } = get();
        const merged = [...lockedPokemon];
        for (const n of names) {
          if (!merged.includes(n) && merged.length < 50) merged.push(n);
        }
        set({ sandboxBox: merged });
        pushToast("info", `Loaded ${label} (${merged.length}/50 Pokémon in box).`);
      },

      importBoxFromText: (rawText, append = true) => {
        const { matched, unmatched } = parseImportedPokemonNames(rawText);
        if (matched.length === 0) {
          get().pushToast("error", "No recognized Champions/VGC Pokémon found in pasted text.");
          return { count: 0, unmatched };
        }
        const existing = append ? get().sandboxBox : [];
        const merged = Array.from(new Set([...existing, ...matched])).slice(0, 50);
        const keptLocks = append
          ? get().lockedPokemon.filter((l) => merged.includes(l))
          : [];
        set({ sandboxBox: merged, lockedPokemon: keptLocks });
        get().pushToast("success", `Box updated (${merged.length}/50 Pokémon).`);
        return { count: matched.length, unmatched };
      },

      clearBox: () => {
        set({ lockedPokemon: [], sandboxBox: [], strategies: [], activeStrategyIdx: 0 });
      },

      runOptimization: async () => {
        const { sandboxBox, lockedPokemon, pushToast } = get();
        if (sandboxBox.length < 6) {
          pushToast(
            "warning",
            `Add ${6 - sandboxBox.length} more Pokémon to your box (minimum 6, maximum 50).`
          );
          return false;
        }
        set({ isOptimizing: true });
        try {
          const { results, usedFallback } = await optimizeTeam(sandboxBox, lockedPokemon);
          set({
            strategies: results,
            activeStrategyIdx: 0,
            isOptimizing: false,
            backendHealth: usedFallback
              ? { ...get().backendHealth, online: false }
              : { ...get().backendHealth, online: true },
          });
          if (usedFallback) {
            pushToast(
              "info",
              `Found ${results.length} optimal combinations from your ${sandboxBox.length}-Pokémon box (Local Engine).`
            );
          } else {
            pushToast(
              "success",
              `Found ${results.length} optimal combinations from your ${sandboxBox.length}-Pokémon box.`
            );
          }
          return true;
        } catch (err: unknown) {
          set({ isOptimizing: false });
          const msg = err instanceof Error ? err.message : "Optimization failed.";
          pushToast("error", msg);
          return false;
        }
      },

      updateMemberBuild: (strategyIdx, memberIdx, patch) => {
        set((state) => {
          const nextStrategies = [...state.strategies];
          const strat = nextStrategies[strategyIdx];
          if (!strat) return state;

          const nextTeam = [...strat.team];
          const member = nextTeam[memberIdx];
          if (!member) return state;

          let updatedMember = {
            ...member,
            build: { ...member.build, ...patch },
          };

          if (patch.item !== undefined) {
            const rebuilt = buildMemberFromCatalog(member.name, patch.item);
            if (rebuilt) {
              updatedMember = {
                ...rebuilt,
                build: {
                  ...updatedMember.build,
                  item: patch.item,
                  megaAbility: rebuilt.build.megaAbility,
                },
              };
            }
          }

          nextTeam[memberIdx] = updatedMember;
          const nextEval = evaluateTeamDetailedClient(nextTeam.map((m) => m.name));
          nextStrategies[strategyIdx] = {
            ...strat,
            team: nextTeam,
            evaluation: {
              ...strat.evaluation,
              sharedWeaknesses: nextEval.sharedWeaknesses,
            },
          };
          return { strategies: nextStrategies };
        });
      },

      copyTeamToClipboard: async (strategy) => {
        const { spreadFormat, includeTeraOnExport, pushToast } = get();
        const text = formatShowdownTeam(strategy.team, {
          spreadFormat,
          includeTera: includeTeraOnExport,
        });
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          pushToast("error", "Clipboard access blocked by browser.");
        }
      },

      saveStrategy: (strategy, customLabel) => {
        const id = `team-${Date.now().toString(36)}`;
        const label =
          customLabel?.trim() ||
          `${strategy.archetype} · ${strategy.team
            .slice(0, 2)
            .map((m) => m.activeForm || m.name)
            .join(" / ")}`;
        const entry: SavedTeam = {
          id,
          label,
          savedAt: Date.now(),
          strategy: structuredClone(strategy),
        };
        set((s) => ({ savedTeams: [entry, ...s.savedTeams].slice(0, 25) }));
      },

      deleteSavedTeam: (id) => {
        set((s) => ({ savedTeams: s.savedTeams.filter((t) => t.id !== id) }));
      },

      loadSavedTeamIntoStage: (saved) => {
        const members = saved.strategy.team.map((m) => m.name);
        set((s) => ({
          strategies: [
            structuredClone(saved.strategy),
            ...s.strategies.filter((st) => st !== saved.strategy),
          ].slice(0, 12),
          activeStrategyIdx: 0,
          sandboxBox: Array.from(new Set([...s.sandboxBox, ...members])).slice(0, 50),
        }));
        get().pushToast("info", `Loaded "${saved.label}" onto analysis stage.`);
      },
    }),
    {
      name: "autoteambuild-box-store",
      partialize: (state) => ({
        spreadFormat: state.spreadFormat,
        includeTeraOnExport: state.includeTeraOnExport,
        sandboxBox: state.sandboxBox,
        lockedPokemon: state.lockedPokemon,
        savedTeams: state.savedTeams,
      }),
    }
  )
);
