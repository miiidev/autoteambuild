import { useMemo, useRef, useState } from "react";
import PokemonSprite from "./PokemonSprite";
import { SegmentedControl } from "./ui/MotionPrimitives";
import { TYPE_COLORS } from "../constants/typeColors";
import { ALL_TYPES, getDefensiveMultiplier } from "../lib/dex";
import { computeEffectiveSpeed } from "../lib/pokemonUtils";
import { getTacticalAdvice } from "../lib/tacticalAdvisor";
import type { OptimizedTeamResult } from "../types/api";
import type { AdviceCategory } from "../types/pokemon";

type AnalyticsTab = "playbook" | "matrix" | "speed";
type SpeedFieldMode = "neutral" | "tailwind" | "trickroom";

const TAB_ORDER: AnalyticsTab[] = ["playbook", "matrix", "speed"];

const TAB_OPTIONS: { value: AnalyticsTab; label: string }[] = [
  { value: "playbook", label: "Playbook & Ledger" },
  { value: "matrix", label: "18-Type Matrix" },
  { value: "speed", label: "Lv.50 Speed Tiers" },
];

const SPEED_MODE_OPTIONS: { value: SpeedFieldMode; label: string }[] = [
  { value: "neutral", label: "Neutral" },
  { value: "tailwind", label: "Tailwind 2×" },
  { value: "trickroom", label: "Trick Room" },
];

const BENCHMARKS = [
  { label: "Timid Whimsicott (Max)", speed: 184 },
  { label: "Jolly Garchomp (Max)", speed: 169 },
  { label: "Timid Charizard (Max)", speed: 167 },
  { label: "Neutral Base 80", speed: 100 },
  { label: "Min Trick Room (Quiet 30s)", speed: 49 },
];

const CATEGORY_STYLES: Record<AdviceCategory, string> = {
  Lead: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/30",
  Pair: "bg-[var(--emerald-soft)] text-[var(--emerald)] border-[var(--emerald)]/30",
  Speed: "bg-[var(--sky-soft)] text-[var(--sky)] border-[var(--sky)]/30",
  Counter: "bg-[var(--gold-soft)] text-[var(--gold)] border-[var(--gold)]/30",
  Gap: "bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/30",
  General: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]",
};

interface TeamAnalyticsProps {
  strategy: OptimizedTeamResult;
}

export default function TeamAnalytics({ strategy }: TeamAnalyticsProps) {
  const [tab, setTab] = useState<AnalyticsTab>("playbook");
  const [dir, setDir] = useState<"right" | "left">("right");
  const prevTabRef = useRef<AnalyticsTab>("playbook");
  const [speedField, setSpeedField] = useState<SpeedFieldMode>("neutral");

  const handleSelectTab = (next: AnalyticsTab) => {
    if (next === tab) return;
    const prevIdx = TAB_ORDER.indexOf(prevTabRef.current);
    const nextIdx = TAB_ORDER.indexOf(next);
    setDir(nextIdx >= prevIdx ? "right" : "left");
    prevTabRef.current = next;
    setTab(next);
  };

  const playbook = useMemo(() => getTacticalAdvice(strategy.team), [strategy.team]);

  const defensiveRows = useMemo(() => {
    return ALL_TYPES.map((atk) => {
      let weakCount = 0;
      let resistCount = 0;
      let immuneCount = 0;
      const mults = strategy.team.map((m) => {
        const ab = m.build?.megaAbility || m.build?.ability;
        const mult = getDefensiveMultiplier(atk, m.types || ["Normal"], ab);
        if (mult === 0) immuneCount++;
        else if (mult >= 2) weakCount++;
        else if (mult <= 0.5) resistCount++;
        return mult;
      });
      return { atk, mults, weakCount, resistCount, immuneCount };
    });
  }, [strategy.team]);

  const speedRows = useMemo(() => {
    const entries = strategy.team.map((m) => {
      const sp = computeEffectiveSpeed(m);
      const fieldSpeed = speedField === "tailwind" ? sp.effective * 2 : sp.effective;
      return {
        member: m,
        rawLv50: sp.rawLv50,
        effective: fieldSpeed,
        itemNote: sp.itemNote,
      };
    });
    entries.sort((a, b) =>
      speedField === "trickroom" ? a.effective - b.effective : b.effective - a.effective
    );
    return entries;
  }, [strategy.team, speedField]);

  const maxSpeedRef = Math.max(220, ...speedRows.map((r) => r.effective));
  const stageAnimClass = dir === "right" ? "t-stage-right" : "t-stage-left";

  return (
    <div className="border-t border-[var(--border-subtle)]">
      {/* Sub-Navigation Bar with Sliding Segmented Controls */}
      <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <div className="overflow-x-auto thin-scroll">
          <SegmentedControl
            ariaLabel="Team analysis view"
            options={TAB_OPTIONS}
            value={tab}
            onChange={handleSelectTab}
          />
        </div>

        {tab === "speed" && (
          <SegmentedControl
            ariaLabel="Speed field condition"
            size="sm"
            accentActive
            options={SPEED_MODE_OPTIONS}
            value={speedField}
            onChange={setSpeedField}
          />
        )}
      </div>

      {/* Tab 1: Playbook & Score Ledger */}
      {tab === "playbook" && (
        <div key="playbook" className={`${stageAnimClass} p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-3 gap-5`}>
          <div className="lg:col-span-2 space-y-2.5">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Gameplan & Matchup Reads
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {playbook.map((note, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ink-primary)]">
                      {note.title}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase border ${
                        CATEGORY_STYLES[note.category]
                      }`}
                    >
                      {note.category}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {note.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Synergy Score Ledger
            </h4>
            <div className="rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {(strategy.evaluation.breakdown || []).slice(0, 8).map((line, i) => {
                const isNeg = line.trim().startsWith("-");
                const isPos = line.trim().startsWith("+");
                return (
                  <div
                    key={i}
                    className="px-3 py-2 text-xs font-mono flex items-center justify-between gap-2"
                  >
                    <span
                      className={
                        isNeg
                          ? "text-[var(--danger)]"
                          : isPos
                            ? "text-[var(--emerald)]"
                            : "text-[var(--ink-secondary)]"
                      }
                    >
                      {line}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: 18-Type Defensive Matrix */}
      {tab === "matrix" && (
        <div key="matrix" className={`${stageAnimClass} p-4 sm:p-5 overflow-x-auto thin-scroll`}>
          <table className="w-full min-w-[640px] text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)] font-mono text-[11px]">
                <th className="py-2 pr-3 text-left font-semibold">Attacking Type</th>
                {strategy.team.map((m) => (
                  <th key={m.name} className="py-2 px-2 text-center font-semibold">
                    <div className="flex flex-col items-center gap-1">
                      <PokemonSprite
                        displayName={m.activeForm || m.name}
                        className="w-7 h-7 object-contain"
                      />
                      <span className="truncate max-w-[78px] text-[10px] text-[var(--ink-secondary)]">
                        {m.activeForm || m.name}
                      </span>
                    </div>
                  </th>
                ))}
                <th className="py-2 pl-3 text-right font-semibold">Team Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
              {defensiveRows.map((row) => {
                const tc = TYPE_COLORS[row.atk];
                const dangerRow = row.weakCount >= 3 && row.resistCount + row.immuneCount < 2;
                return (
                  <tr
                    key={row.atk}
                    className={
                      dangerRow
                        ? "bg-[var(--danger-soft)]/35"
                        : "transition-colors duration-150 hover:bg-[var(--bg-subtle)]/65"
                    }
                  >
                    <td className="py-1.5 pr-3">
                      <div className="inline-flex items-center gap-2">
                        <span className={`w-4.5 h-4.5 rounded flex items-center justify-center ${tc.bg}`}>
                          <img src={tc.icon} alt={row.atk} className="w-3 h-3 brightness-0 invert" />
                        </span>
                        <span className="font-sans font-semibold text-xs text-[var(--ink-primary)]">
                          {row.atk}
                        </span>
                      </div>
                    </td>
                    {row.mults.map((mult, mIdx) => {
                      let text = "1×";
                      let badge = "text-[var(--ink-muted)]/55";
                      if (mult === 0) {
                        text = "IMM";
                        badge = "bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold px-1.5 py-0.5 rounded";
                      } else if (mult === 0.25) {
                        text = "¼×";
                        badge = "text-[var(--emerald)] font-bold";
                      } else if (mult === 0.5) {
                        text = "½×";
                        badge = "text-[var(--emerald)]";
                      } else if (mult === 2) {
                        text = "2×";
                        badge = "text-[var(--gold)] font-bold";
                      } else if (mult >= 4) {
                        text = "4×";
                        badge = "bg-[var(--danger-soft)] text-[var(--danger)] font-bold px-1.5 py-0.5 rounded";
                      }
                      return (
                        <td key={mIdx} className="py-1.5 px-2 text-center text-[11px]">
                          <span className={badge}>{text}</span>
                        </td>
                      );
                    })}
                    <td className="py-1.5 pl-3 text-right text-[11px]">
                      <span
                        className={
                          row.weakCount >= 3
                            ? "text-[var(--danger)] font-bold"
                            : "text-[var(--ink-secondary)]"
                        }
                      >
                        {row.weakCount}W
                      </span>
                      <span className="text-[var(--ink-muted)] mx-1">/</span>
                      <span className="text-[var(--emerald)]">
                        {row.resistCount + row.immuneCount}R
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Lv.50 Speed Tiers (GPU scaleX bars) */}
      {tab === "speed" && (
        <div key="speed" className={`${stageAnimClass} p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-3 gap-5`}>
          <div className="lg:col-span-2 space-y-2.5">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Turn Order ({speedField === "trickroom" ? "Slowest Moves First" : "Fastest Moves First"})
            </h4>
            <div className="space-y-2">
              {speedRows.map((row, orderIdx) => {
                const ratio = Math.min(1, Math.max(0.08, row.effective / maxSpeedRef));
                return (
                  <div
                    key={row.member.name}
                    className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center gap-3"
                  >
                    <span className="w-5 font-mono text-xs font-bold text-[var(--ink-muted)] tabular-nums">
                      #{orderIdx + 1}
                    </span>
                    <PokemonSprite
                      displayName={row.member.activeForm || row.member.name}
                      className="w-8 h-8 object-contain shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                            {row.member.activeForm || row.member.name}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                            {row.member.build?.nature}
                          </span>
                          {row.itemNote && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[var(--gold-soft)] text-[var(--gold)]">
                              {row.itemNote}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                          {row.effective} SPE
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          className="h-full w-full rounded-full bg-[var(--accent)] origin-left transition-transform duration-200 ease-[var(--ease-enter)]"
                          style={{ transform: `scaleX(${ratio})` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Lv.50 Ladder Benchmarks
            </h4>
            <div className="rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] font-mono text-xs tabular-nums">
              {BENCHMARKS.map((bm) => (
                <div key={bm.label} className="px-3 py-2.5 flex items-center justify-between gap-2">
                  <span className="font-sans text-[var(--ink-secondary)]">{bm.label}</span>
                  <span className="font-bold text-[var(--ink-primary)]">{bm.speed}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
