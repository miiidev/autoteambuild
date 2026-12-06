import { TYPE_COLORS } from "../constants/typeColors";
import { getMoveMetadata } from "../lib/dex";

interface MoveItemProps {
  moveName: string;
  usage?: string;
  selected?: boolean;
  onClick?: () => void;
  compact?: boolean;
}

export default function MoveItem({
  moveName,
  usage,
  selected = false,
  onClick,
  compact = false,
}: MoveItemProps) {
  const meta = getMoveMetadata(moveName);
  const style = TYPE_COLORS[meta.type] || TYPE_COLORS.Normal;

  const catLabel =
    meta.category === "Physical" ? "PHY" : meta.category === "Special" ? "SPC" : "STA";
  const catStyle =
    meta.category === "Physical"
      ? "text-[var(--accent)] bg-[var(--accent-soft)]"
      : meta.category === "Special"
        ? "text-[#578FD4] bg-[#578FD4]/15"
        : "text-[var(--ink-muted)] bg-[var(--bg-subtle)]";

  if (compact) {
    return (
      <div
        title={meta.shortDesc ? `${meta.name} (${catLabel}${meta.basePower ? ` · ${meta.basePower} BP` : ""}): ${meta.shortDesc}` : meta.name}
        className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] leading-tight"
      >
        <span
          className={`w-3.5 h-3.5 rounded-sm flex items-center justify-center shrink-0 ${style.bg}`}
        >
          <img src={style.icon} alt={meta.type} className="w-2.5 h-2.5 brightness-0 invert" />
        </span>
        <span className="font-medium text-[var(--ink-primary)] truncate">{meta.name}</span>
      </div>
    );
  }

  const Component = onClick ? "button" : "div";

  return (
    <Component
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={meta.shortDesc}
      className={`w-full text-left flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border transition-colors duration-150 ${
        selected
          ? "bg-[var(--accent-soft)] border-[var(--accent)]"
          : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${style.bg}`}>
          <img src={style.icon} alt={meta.type} className="w-3.5 h-3.5 brightness-0 invert" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
              {meta.name}
            </span>
            <span className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded ${catStyle}`}>
              {catLabel}
            </span>
          </div>
          {meta.shortDesc && (
            <p className="text-[11px] text-[var(--ink-muted)] truncate max-w-[260px]">
              {meta.shortDesc}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
        {meta.basePower > 0 && (
          <span className="text-[var(--ink-secondary)]">{meta.basePower} BP</span>
        )}
        {usage && (
          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-semibold">
            {usage}
          </span>
        )}
      </div>
    </Component>
  );
}
