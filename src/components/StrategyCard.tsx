import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import BookmarkAddRoundedIcon from "@mui/icons-material/BookmarkAddRounded";
import BookmarkAddedRoundedIcon from "@mui/icons-material/BookmarkAddedRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import PokemonSprite from "./PokemonSprite";
import MoveItem from "./MoveItem";
import TeamAnalytics from "./TeamAnalytics";
import { ConfirmButton, RollingNumber } from "./ui/MotionPrimitives";
import { TYPE_COLORS } from "../constants/typeColors";
import { formatSpreadString } from "../lib/pokemonUtils";
import { useTeamStore } from "../store/useTeamStore";
import type { OptimizedTeamResult } from "../types/api";

interface StrategyCardProps {
  strategy: OptimizedTeamResult;
  strategyIndex: number;
  direction?: "right" | "left";
  onInspectMember: (memberIdx: number) => void;
}

export default function StrategyCard({
  strategy,
  strategyIndex,
  direction = "right",
  onInspectMember,
}: StrategyCardProps) {
  const spreadFormat = useTeamStore((s) => s.spreadFormat);
  const includeTeraOnExport = useTeamStore((s) => s.includeTeraOnExport);
  const setIncludeTeraOnExport = useTeamStore((s) => s.setIncludeTeraOnExport);
  const lockedPokemon = useTeamStore((s) => s.lockedPokemon);
  const copyTeamToClipboard = useTeamStore((s) => s.copyTeamToClipboard);
  const saveStrategy = useTeamStore((s) => s.saveStrategy);

  const subs = strategy.evaluation.subscores || {
    defensive: strategy.evaluation.score || 100,
    roles: 90,
    synergy: Math.max(0, strategy.score - (strategy.evaluation.score || 100)),
    viability: 60,
  };

  const metrics = [
    { label: "Defensive Matrix", val: subs.defensive, max: 185, color: "bg-[var(--emerald)]" },
    { label: "Role Compression", val: subs.roles, max: 160, color: "bg-[var(--sky)]" },
    { label: "Pair & Mode Synergy", val: subs.synergy, max: 170, color: "bg-[var(--accent)]" },
    { label: "Meta Viability", val: subs.viability, max: 75, color: "bg-[var(--gold)]" },
  ];

  const animClass = direction === "right" ? "t-stage-right" : "t-stage-left";

  return (
    <article className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-[var(--shadow-panel)] overflow-hidden">
      {/* Stage Header */}
      <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] tabular-nums">
              COMBINATION #{strategyIndex + 1}
            </span>
            <h3 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {strategy.archetype}
            </h3>
            {strategy.meta && (
              <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                · {strategy.meta.elapsedMs}ms ({strategy.meta.engine === "local" ? "Local" : "RL + Beam"})
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-secondary)] mt-1">
            Composite Synergy Rating:{" "}
            <RollingNumber
              value={strategy.score}
              format={(n) => n.toFixed(1)}
              className="font-mono font-bold text-[var(--ink-primary)]"
            />{" "}
            · Click any member card to customize moves, held item, nature, or spread.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="t-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTeraOnExport}
              onChange={(e) => setIncludeTeraOnExport(e.target.checked)}
              className="accent-[var(--accent)] rounded"
            />
            <span>Include Tera</span>
          </label>

          {/* In-Place Confirmation Button: Save Team */}
          <ConfirmButton
            variant="secondary"
            onClick={() => saveStrategy(strategy)}
            idleIcon={<BookmarkAddRoundedIcon sx={{ fontSize: 15 }} />}
            confirmIcon={<BookmarkAddedRoundedIcon sx={{ fontSize: 15 }} />}
            idleLabel="Save Team"
            confirmLabel="Saved to Vault"
          />

          {/* In-Place Confirmation Button: Copy Paste */}
          <ConfirmButton
            variant="primary"
            onClick={() => copyTeamToClipboard(strategy)}
            idleIcon={<ContentCopyRoundedIcon sx={{ fontSize: 14 }} />}
            confirmIcon={<CheckRoundedIcon sx={{ fontSize: 15 }} />}
            idleLabel={`Copy ${spreadFormat === "champions" ? "Champions" : "Showdown"} Paste`}
            confirmLabel="Copied Paste!"
          />
        </div>
      </div>

      {/* 4 Telemetry Sub-Score Strip (GPU scaleX transitions) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40">
        {metrics.map((m) => {
          const ratio = Math.min(1, Math.max(0.04, m.val / m.max));
          return (
            <div key={m.label} className="px-4 py-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--ink-secondary)]">{m.label}</span>
                <RollingNumber
                  value={Math.round(m.val)}
                  className="font-mono font-bold text-[var(--ink-primary)]"
                />
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className={`h-full w-full rounded-full ${m.color} origin-left transition-transform duration-300 ease-[var(--ease-enter)]`}
                  style={{ transform: `scaleX(${ratio})` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Directional Body: 6 Open-Team-Sheet Member Cards */}
      <div
        key={`combo-body-${strategyIndex}`}
        className={`${animClass} p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3`}
      >
        {strategy.team.map((member, memberIdx) => {
          const isLocked = lockedPokemon.includes(member.name);
          const displayForm = member.activeForm || member.name;
          const activeAbility = member.build?.megaAbility || member.build?.ability || "Standard";
          const formattedSpread = formatSpreadString(member.build?.evs, spreadFormat);

          return (
            <div
              key={`${member.name}-${memberIdx}`}
              onClick={() => onInspectMember(memberIdx)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onInspectMember(memberIdx);
                }
              }}
              className="t-card rounded-lg p-3.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer flex flex-col justify-between gap-3"
            >
              {/* Top Member Header */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-13 h-13 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                    <PokemonSprite displayName={displayForm} className="max-h-11 max-w-11 object-contain" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-[var(--ink-primary)] truncate">
                        {displayForm}
                      </span>
                      {member.isMega && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-[var(--gold-soft)] text-[var(--gold)] shrink-0">
                          MEGA
                        </span>
                      )}
                      {isLocked && (
                        <LockRoundedIcon
                          sx={{ fontSize: 12 }}
                          className="text-[var(--gold)] shrink-0"
                          titleAccess="Pinned in Box"
                        />
                      )}
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)] truncate mt-0.5">
                      @ {member.build?.item || "No Item"} · {activeAbility}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate mt-0.5 tabular-nums">
                      {member.build?.nature} · {formattedSpread}
                    </p>
                  </div>
                </div>

                {/* Types + Tune Affordance */}
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    {(member.types || ["Normal"]).map((t) => {
                      const normT = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
                      const tc = TYPE_COLORS[normT] || TYPE_COLORS.Normal;
                      return (
                        <span
                          key={t}
                          title={normT}
                          className={`w-4.5 h-4.5 rounded flex items-center justify-center ${tc.bg}`}
                        >
                          <img src={tc.icon} alt={normT} className="w-3 h-3 brightness-0 invert" />
                        </span>
                      );
                    })}
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                    <TuneRoundedIcon sx={{ fontSize: 12 }} />
                    Tune Set
                  </span>
                </div>
              </div>

              {/* 4 Moves Compact Open-Team-Sheet Grid */}
              <div className="grid grid-cols-2 gap-1.5">
                {(member.build?.moves || []).slice(0, 4).map((mv, mIdx) => (
                  <MoveItem key={`${mv}-${mIdx}`} moveName={mv} compact />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Deep Analytical Tabs */}
      <TeamAnalytics strategy={strategy} />
    </article>
  );
}
