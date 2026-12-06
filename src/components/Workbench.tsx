import { useMemo, useState } from "react";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import LockOpenRoundedIcon from "@mui/icons-material/LockOpenRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import DeleteSweepRoundedIcon from "@mui/icons-material/DeleteSweepRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import PokemonSprite from "./PokemonSprite";
import { RollingNumber } from "./ui/MotionPrimitives";
import { TYPE_COLORS } from "../constants/typeColors";
import { getCatalogEntry, META_POOL_PRESETS } from "../lib/dex";
import { countCombinations } from "../lib/teamOptimizer";
import { useTeamStore } from "../store/useTeamStore";

const BOX_CAPACITY = 50;
const KEY_BOX_ROLES = ["Fake Out", "Tailwind", "Trick Room", "Intimidate", "Redirect", "Pivot"];

interface WorkbenchProps {
  onRunSynthesize: () => void;
}

export default function Workbench({ onRunSynthesize }: WorkbenchProps) {
  const sandboxBox = useTeamStore((s) => s.sandboxBox);
  const lockedPokemon = useTeamStore((s) => s.lockedPokemon);
  const isOptimizing = useTeamStore((s) => s.isOptimizing);
  const removePokemon = useTeamStore((s) => s.removePokemon);
  const toggleLock = useTeamStore((s) => s.toggleLock);
  const loadPoolPreset = useTeamStore((s) => s.loadPoolPreset);
  const clearBox = useTeamStore((s) => s.clearBox);

  const [exitingNames, setExitingNames] = useState<Set<string>>(new Set());
  const [showAll50Slots, setShowAll50Slots] = useState(false);
  const [shakePrompt, setShakePrompt] = useState(false);

  const canSynthesize = sandboxBox.length >= 6;
  const freePoolCount = Math.max(0, sandboxBox.length - lockedPokemon.length);
  const freeSlotsNeeded = Math.max(0, 6 - lockedPokemon.length);

  const possibleCombinations = useMemo(() => {
    if (!canSynthesize) return 0;
    return countCombinations(freePoolCount, freeSlotsNeeded);
  }, [canSynthesize, freePoolCount, freeSlotsNeeded]);

  const boxRoleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const name of sandboxBox) {
      const entry = getCatalogEntry(name);
      if (!entry) continue;
      for (const r of entry.roles) {
        counts[r] = (counts[r] || 0) + 1;
      }
    }
    return counts;
  }, [sandboxBox]);

  // Animated exit before removing from Zustand store so slots settle gracefully
  const handleAnimatedRemove = (name: string) => {
    setExitingNames((prev) => new Set(prev).add(name));
    window.setTimeout(() => {
      removePokemon(name);
      setExitingNames((prev) => {
        const next = new Set(prev);
        next.delete(name);
        return next;
      });
    }, 130);
  };

  const handleTriggerSynthesize = () => {
    if (!canSynthesize) {
      setShakePrompt(true);
      window.setTimeout(() => setShakePrompt(false), 260);
    }
    onRunSynthesize();
  };

  // Show filled slots + next open row cleanly (min 15 slots, up to 50) or all 50 slots when toggled
  const visibleSlotCount = showAll50Slots
    ? BOX_CAPACITY
    : Math.min(BOX_CAPACITY, Math.max(15, Math.ceil((sandboxBox.length + 5) / 5) * 5));

  return (
    <section className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-[var(--shadow-panel)] flex flex-col h-[640px] overflow-hidden">
      {/* Header + 6-to-50 Readiness Bar */}
      <div className="p-4 border-b border-[var(--border-subtle)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ink-primary)]">
                Your 50-Pokémon Box
              </h2>
              <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold tabular-nums bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-baseline">
                <RollingNumber value={sandboxBox.length} />
                <span className="opacity-70">/{BOX_CAPACITY}</span>
              </span>
              {lockedPokemon.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-bold tabular-nums bg-[var(--gold-soft)] text-[var(--gold)]">
                  <LockRoundedIcon sx={{ fontSize: 11 }} />
                  {lockedPokemon.length}/6 Pinned
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
              Drop 6 to 50 Pokémon here. Pin favorites with the lock icon to keep them on every suggested team.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAll50Slots((v) => !v)}
              title={showAll50Slots ? "Show compact active box" : "Show all 50 numbered box slots"}
              className={`t-press px-2 py-1.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 ${
                showAll50Slots
                  ? "bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--ink-primary)]"
                  : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <GridViewRoundedIcon sx={{ fontSize: 14 }} />
              <span className="hidden sm:inline">{showAll50Slots ? "50 Slots" : "Compact"}</span>
            </button>

            {sandboxBox.length > 0 && (
              <button
                type="button"
                onClick={clearBox}
                title="Empty all 50 box slots"
                className="t-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-subtle)] hover:bg-[var(--danger-soft)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--danger)]"
              >
                <DeleteSweepRoundedIcon sx={{ fontSize: 15 }} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Segmented 6-Minimum Readiness + Capacity Track */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 flex-1" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, segIdx) => {
              const filled = sandboxBox.length > segIdx;
              return (
                <div
                  key={segIdx}
                  className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                    filled
                      ? canSynthesize
                        ? "bg-[var(--emerald)]"
                        : "bg-[var(--accent)]"
                      : "bg-[var(--bg-elevated)]"
                  }`}
                />
              );
            })}
            <div className="h-3 w-px bg-[var(--border-strong)] mx-0.5" title="Minimum 6 Pokémon threshold" />
            <div className="h-1.5 flex-[2] rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-transform duration-200 origin-left"
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, (sandboxBox.length - 6) / 44))})`,
                }}
              />
            </div>
          </div>
          <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums shrink-0">
            {canSynthesize ? "Ready" : `${sandboxBox.length}/6 min`}
          </span>
        </div>

        {/* Sample Box Templates */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 thin-scroll">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)] shrink-0">
            Sample Boxes:
          </span>
          {META_POOL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.desc}
              onClick={() => loadPoolPreset(preset.getNames(), preset.label)}
              className="t-press px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              + {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Visual PC Box Grid */}
      <div className="flex-1 overflow-y-auto p-3.5 thin-scroll">
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5 gap-2">
          {Array.from({ length: visibleSlotCount }).map((_, idx) => {
            const name = sandboxBox[idx];
            const entry = name ? getCatalogEntry(name) : undefined;
            const isLocked = Boolean(name && lockedPokemon.includes(name));
            const isExiting = Boolean(name && exitingNames.has(name));

            if (!name || !entry) {
              const isMinTarget = idx < 6;
              return (
                <div
                  key={`empty-${idx}`}
                  className={`h-22 rounded-lg border border-dashed flex flex-col items-center justify-center select-none ${
                    isMinTarget
                      ? "border-[var(--border-strong)]/70 bg-[var(--bg-subtle)]/65"
                      : "border-[var(--border-subtle)]/60 bg-[var(--bg-subtle)]/30"
                  }`}
                >
                  <span className="font-mono text-[10px] font-semibold text-[var(--ink-muted)]/55 tabular-nums">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  {isMinTarget && (
                    <span className="text-[9px] text-[var(--ink-muted)]/65 mt-0.5">
                      Required
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div
                key={name}
                className={`t-slot-filled ${isExiting ? "t-slot-exiting" : ""} relative h-22 rounded-lg border p-1.5 flex flex-col justify-between ${
                  isLocked
                    ? "bg-[var(--gold-soft)]/50 border-[var(--gold)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                }`}
              >
                {/* Top Slot Controls: Pin/Lock + Remove */}
                <div className="flex items-center justify-between z-10">
                  <button
                    type="button"
                    onClick={() => toggleLock(name)}
                    title={
                      isLocked
                        ? "Unpin (allow teams without this Pokémon)"
                        : "Pin into every suggested 6-Pokémon combination"
                    }
                    className={`t-press w-5 h-5 rounded flex items-center justify-center ${
                      isLocked
                        ? "bg-[var(--gold)] text-black"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--gold)]"
                    }`}
                  >
                    {isLocked ? (
                      <LockRoundedIcon sx={{ fontSize: 11 }} />
                    ) : (
                      <LockOpenRoundedIcon sx={{ fontSize: 11 }} />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAnimatedRemove(name)}
                    title={`Remove ${name} from box`}
                    aria-label={`Remove ${name} from box`}
                    className="t-press w-5 h-5 rounded flex items-center justify-center bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <CloseRoundedIcon sx={{ fontSize: 12 }} />
                  </button>
                </div>

                {/* Pokémon Sprite */}
                <div className="h-9 flex items-center justify-center pointer-events-none">
                  <PokemonSprite displayName={name} className="max-h-9 max-w-9 object-contain" />
                </div>

                {/* Name + Mini Type Dots */}
                <div className="flex items-center justify-between gap-1 px-0.5">
                  <span className="text-[10px] font-semibold text-[var(--ink-primary)] truncate">
                    {name}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {entry.types.map((t) => {
                      const tc = TYPE_COLORS[t] || TYPE_COLORS.Normal;
                      return (
                        <span
                          key={t}
                          className={`w-2 h-2 rounded-full ${tc.bg}`}
                          title={t}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!showAll50Slots && visibleSlotCount < BOX_CAPACITY && (
          <button
            type="button"
            onClick={() => setShowAll50Slots(true)}
            className="t-press w-full mt-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
          >
            + View all {BOX_CAPACITY} box slots ({BOX_CAPACITY - sandboxBox.length} open)
          </button>
        )}
      </div>

      {/* Box Synergy Readiness & Synthesize Action Footer */}
      <div className="p-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-2.5 shrink-0">
        {/* Available Roles in Box */}
        <div className="flex flex-wrap items-center gap-1 text-[10px]">
          <span className="font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)] mr-1">
            Box Roles:
          </span>
          {KEY_BOX_ROLES.map((role) => {
            const count = boxRoleCounts[role] || 0;
            return (
              <span
                key={role}
                className={`px-1.5 py-0.5 rounded font-mono tabular-nums border transition-colors duration-150 ${
                  count > 0
                    ? "bg-[var(--emerald-soft)] text-[var(--emerald)] border-[var(--emerald)]/30 font-semibold"
                    : "bg-[var(--bg-panel)] text-[var(--ink-muted)] border-[var(--border-subtle)]"
                }`}
              >
                {role} {count > 0 ? `(${count})` : ""}
              </span>
            );
          })}
        </div>

        {/* Combinatorial Status + Primary CTA */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <div className={`min-w-0 ${shakePrompt ? "t-shake" : ""}`}>
            {canSynthesize ? (
              <p className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums truncate">
                <RollingNumber
                  value={possibleCombinations}
                  className="font-bold text-[var(--ink-primary)]"
                />{" "}
                possible 6-Pokémon combinations
              </p>
            ) : (
              <p className="text-xs text-[var(--ink-muted)] truncate">
                Add{" "}
                <span className="font-mono font-bold text-[var(--ink-primary)]">
                  {6 - sandboxBox.length}
                </span>{" "}
                more Pokémon to unlock synthesis
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={isOptimizing}
            onClick={handleTriggerSynthesize}
            title="Shortcut: Ctrl + Enter (or Cmd + Enter)"
            className={`t-press inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold shrink-0 ${
              isOptimizing
                ? "bg-[var(--bg-elevated)] text-[var(--ink-muted)] border border-[var(--border-subtle)] cursor-wait"
                : !canSynthesize
                  ? "bg-[var(--bg-elevated)] text-[var(--ink-muted)] border border-[var(--border-subtle)]"
                  : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] shadow-sm"
            }`}
          >
            <BoltRoundedIcon sx={{ fontSize: 16 }} />
            <span>{isOptimizing ? "Searching Box..." : "Find Best Combinations"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
