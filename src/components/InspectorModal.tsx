import { useState } from "react";
import PokemonSprite from "./PokemonSprite";
import MoveItem from "./MoveItem";
import {
  RollingNumber,
  SegmentedControl,
  SlideDrawer,
} from "./ui/MotionPrimitives";
import { TYPE_COLORS } from "../constants/typeColors";
import {
  ALL_TYPES,
  getAbilityDescription,
  getItemDescription,
} from "../lib/dex";
import {
  computeRealLv50Stats,
  formatSpreadString,
  toChampionsPointsMap,
  toShowdownEVsMap,
  type StatKey,
} from "../lib/pokemonUtils";
import { useTeamStore } from "../store/useTeamStore";
import type { EnrichedTeamMember, SpreadFormat } from "../types/pokemon";

interface InspectorModalProps {
  strategyIdx: number;
  memberIdx: number | null;
  member: EnrichedTeamMember | null;
  onClose: () => void;
}

const STAT_META: { key: StatKey; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "attack", label: "ATK" },
  { key: "defense", label: "DEF" },
  { key: "special-attack", label: "SPA" },
  { key: "special-defense", label: "SPD" },
  { key: "speed", label: "SPE" },
];

const SPREAD_OPTIONS: { value: SpreadFormat; label: string }[] = [
  { value: "champions", label: "32-PT" },
  { value: "showdown", label: "252 EV" },
];

export default function InspectorModal({
  strategyIdx,
  memberIdx,
  member,
  onClose,
}: InspectorModalProps) {
  const spreadFormat = useTeamStore((s) => s.spreadFormat);
  const setSpreadFormat = useTeamStore((s) => s.setSpreadFormat);
  const updateMemberBuild = useTeamStore((s) => s.updateMemberBuild);

  // Preserve last non-null member & index in state during 200ms close animation
  const [cachedData, setCachedData] = useState<{
    member: EnrichedTeamMember;
    memberIdx: number;
  } | null>(member && memberIdx !== null ? { member, memberIdx } : null);

  if (
    member &&
    memberIdx !== null &&
    (cachedData?.member !== member || cachedData?.memberIdx !== memberIdx)
  ) {
    setCachedData({ member, memberIdx });
  }

  const activeData = member && memberIdx !== null ? { member, memberIdx } : cachedData;
  const isOpen = Boolean(member && memberIdx !== null);

  if (!activeData) return null;

  const { member: m, memberIdx: mIdx } = activeData;
  const displayForm = m.activeForm || m.name;
  const build = m.build;
  const options = m.options;

  const realStats = computeRealLv50Stats(m.stats, build.evs, build.nature);
  const ptsMap =
    spreadFormat === "champions"
      ? toChampionsPointsMap(build.evs)
      : toShowdownEVsMap(build.evs);
  const maxInvest = spreadFormat === "champions" ? 32 : 252;

  const handleToggleMove = (moveName: string) => {
    const current = [...(build.moves || [])];
    if (current.includes(moveName)) {
      if (current.length <= 1) return;
      updateMemberBuild(strategyIdx, mIdx, {
        moves: current.filter((mv) => mv !== moveName),
      });
    } else {
      const next = current.length >= 4 ? [...current.slice(1), moveName] : [...current, moveName];
      updateMemberBuild(strategyIdx, mIdx, { moves: next });
    }
  };

  const itemDesc = getItemDescription(build.item);
  const abilityDesc = getAbilityDescription(build.megaAbility || build.ability);

  return (
    <SlideDrawer
      open={isOpen}
      onClose={onClose}
      headerLead={
        <div className="w-13 h-13 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
          <PokemonSprite displayName={displayForm} className="max-h-11 max-w-11 object-contain" />
        </div>
      }
      title={
        <span className="inline-flex items-center gap-2">
          <span>{displayForm}</span>
          {m.tier && (
            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-[var(--accent-soft)] text-[var(--accent)]">
              TIER {m.tier}
            </span>
          )}
        </span>
      }
      subtitle={
        <span className="inline-flex items-center gap-1.5 mt-0.5">
          {(m.types || ["Normal"]).map((t) => {
            const normT = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
            const tc = TYPE_COLORS[normT] || TYPE_COLORS.Normal;
            return (
              <span
                key={t}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold text-white ${tc.bg}`}
              >
                <img src={tc.icon} alt={normT} className="w-3 h-3 brightness-0 invert" />
                {normT}
              </span>
            );
          })}
        </span>
      }
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-6 thin-scroll">
        {/* Live Stat & Spread Table (GPU scaleX bars + Odometer Rolling Real Stats) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Lv.50 Battle Stats & Investment
            </h3>
            <SegmentedControl
              ariaLabel="Inspector spread scale"
              size="sm"
              accentActive
              options={SPREAD_OPTIONS}
              value={spreadFormat}
              onChange={setSpreadFormat}
            />
          </div>

          <div className="rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-3.5 space-y-2.5 font-mono text-xs tabular-nums">
            <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)] pb-1 border-b border-[var(--border-subtle)]">
              <span>STAT / BASE</span>
              <span>INVESTMENT → LV.50 REAL</span>
            </div>
            {STAT_META.map(({ key, label }) => {
              const statObj = m.stats?.find((s) => s.name === key);
              const baseVal = statObj?.base_stat ?? 80;
              const realVal = realStats[key];
              const invVal = ptsMap[key] || 0;
              const baseRatio = Math.min(1, baseVal / 180);
              const invRatio = Math.min(1, invVal / maxInvest);

              return (
                <div key={key} className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-2 text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {label}
                  </span>
                  <span className="col-span-2 text-right text-[11px] text-[var(--ink-muted)]">
                    {baseVal}
                  </span>
                  <div className="col-span-5 flex flex-col gap-1">
                    <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <div
                        className="h-full w-full rounded-full bg-[var(--emerald)] origin-left transition-transform duration-200 ease-[var(--ease-enter)]"
                        style={{ transform: `scaleX(${baseRatio})` }}
                      />
                    </div>
                    <div className="h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <div
                        className="h-full w-full rounded-full bg-[var(--accent)] origin-left transition-transform duration-200 ease-[var(--ease-enter)]"
                        style={{ transform: `scaleX(${invRatio})` }}
                      />
                    </div>
                  </div>
                  <span className="col-span-3 text-right text-[11px]">
                    <span className={invVal > 0 ? "text-[var(--accent)] font-semibold" : "text-[var(--ink-muted)]"}>
                      {invVal > 0 ? `+${invVal}` : "0"}
                    </span>{" "}
                    <RollingNumber
                      value={realVal}
                      className="font-bold text-[var(--ink-primary)]"
                    />
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Held Item Selector */}
        <section className="space-y-2">
          <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Held Item (Ladder Usage %)
          </h3>
          {itemDesc && <p className="text-xs text-[var(--ink-secondary)]">{itemDesc}</p>}
          <div className="grid grid-cols-2 gap-1.5">
            {(options?.items && options.items.length > 0
              ? options.items
              : [{ name: build.item, usage: "Default" }]
            ).map((it) => {
              const selected = build.item === it.name;
              return (
                <button
                  key={it.name}
                  type="button"
                  onClick={() => updateMemberBuild(strategyIdx, mIdx, { item: it.name })}
                  className={`t-press px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 text-xs ${
                    selected
                      ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink-primary)] font-semibold"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)]"
                  }`}
                >
                  <span className="truncate">{it.name}</span>
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0 tabular-nums">
                    {it.usage}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Ability & Nature Row */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Ability {build.megaAbility ? `(Mega: ${build.megaAbility})` : ""}
            </h3>
            <div className="space-y-1.5">
              {(options?.abilities && options.abilities.length > 0
                ? options.abilities
                : [{ name: build.ability, usage: "Default" }]
              ).map((ab) => {
                const selected = build.ability === ab.name;
                return (
                  <button
                    key={ab.name}
                    type="button"
                    onClick={() => updateMemberBuild(strategyIdx, mIdx, { ability: ab.name })}
                    className={`t-press w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between text-xs ${
                      selected
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink-primary)] font-semibold"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <span className="truncate">{ab.name}</span>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                      {ab.usage}
                    </span>
                  </button>
                );
              })}
            </div>
            {abilityDesc && (
              <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">{abilityDesc}</p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Nature & Tera Type
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {(options?.natures && options.natures.length > 0
                ? options.natures.slice(0, 4)
                : [{ name: build.nature, usage: "" }]
              ).map((nat) => {
                const selected = build.nature === nat.name;
                return (
                  <button
                    key={nat.name}
                    type="button"
                    onClick={() => updateMemberBuild(strategyIdx, mIdx, { nature: nat.name })}
                    className={`t-press px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between ${
                      selected
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink-primary)] font-semibold"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <span>{nat.name}</span>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">{nat.usage}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <label htmlFor="tera-select" className="block text-[11px] text-[var(--ink-muted)] mb-1">
                Optional Tera Type
              </label>
              <select
                id="tera-select"
                value={build.teraType || m.types[0] || "Normal"}
                onChange={(e) => updateMemberBuild(strategyIdx, mIdx, { teraType: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg text-xs bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
              >
                {ALL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    Tera {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Ladder Spread Presets */}
        {options?.evs && options.evs.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Ladder Spread Allocations ({spreadFormat === "champions" ? "32-pt Scale" : "Showdown 252 EV Scale"})
            </h3>
            <div className="space-y-1.5">
              {options.evs.map((sp) => {
                const selected = build.evs === sp.name;
                return (
                  <button
                    key={sp.name}
                    type="button"
                    onClick={() => updateMemberBuild(strategyIdx, mIdx, { evs: sp.name })}
                    className={`t-press w-full px-3 py-2 rounded-lg border flex items-center justify-between text-xs font-mono tabular-nums ${
                      selected
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink-primary)] font-bold"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span>{formatSpreadString(sp.name, spreadFormat)}</span>
                    <span className="text-[10px] text-[var(--ink-muted)]">{sp.usage}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4-Move Selector */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Moveset ({build.moves.length}/4 Active)
            </h3>
            <span className="text-[11px] text-[var(--ink-muted)]">
              Click any ladder move to swap
            </span>
          </div>

          <div className="space-y-1.5">
            {(options?.moves && options.moves.length > 0
              ? options.moves
              : build.moves.map((mv) => ({ name: mv, usage: "" }))
            ).map((mv) => (
              <MoveItem
                key={mv.name}
                moveName={mv.name}
                usage={mv.usage}
                selected={build.moves.includes(mv.name)}
                onClick={() => handleToggleMove(mv.name)}
              />
            ))}
          </div>
        </section>
      </div>
    </SlideDrawer>
  );
}
