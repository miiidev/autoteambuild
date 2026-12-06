import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";

/**
 * 1. SegmentedControl with GPU-translated sliding active pill indicator.
 */
export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  badge?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
  accentActive?: boolean;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  accentActive = false,
  ariaLabel,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ x: number; width: number; ready: boolean }>({
    x: 0,
    width: 0,
    ready: false,
  });

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  useLayoutEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const activeBtn = btnRefs.current[activeIndex];
      if (!container || !activeBtn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = activeBtn.getBoundingClientRect();
      setPill({
        x: bRect.left - cRect.left - container.clientLeft,
        width: bRect.width,
        ready: true,
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeIndex, options.length]);

  const padClass = size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs";

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className="relative inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] select-none"
    >
      {pill.ready && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-md ${
            accentActive
              ? "bg-[var(--accent)] shadow-xs"
              : "bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-xs"
          }`}
          style={{
            width: `${pill.width}px`,
            transform: `translate3d(${pill.x}px, 0, 0)`,
            transition:
              "transform 220ms var(--ease-move), width 220ms var(--ease-move)",
          }}
        />
      )}

      {options.map((opt, idx) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            role="tab"
            aria-selected={isActive}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-colors duration-150 ${padClass} ${
              isActive
                ? accentActive
                  ? "text-[var(--accent-ink)]"
                  : "text-[var(--ink-primary)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && opt.badge !== null && (
              <span
                className={`font-mono text-[10px] tabular-nums px-1 rounded ${
                  isActive && accentActive
                    ? "bg-black/20 text-[var(--accent-ink)]"
                    : "bg-[var(--bg-elevated)] text-[var(--ink-secondary)]"
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 2. Odometer Digit Roll Counter: rolls only changed digits in the direction of change.
 */
interface RollingNumberProps {
  value: number;
  format?: (n: number) => string;
  className?: string;
}

export function RollingNumber({
  value,
  format = (n) => n.toLocaleString(),
  className = "",
}: RollingNumberProps) {
  const prevValueRef = useRef<number>(value);
  const [renderState, setRenderState] = useState<{
    formatted: string;
    prevFormatted: string;
    dir: 1 | -1;
    tick: number;
  }>({
    formatted: format(value),
    prevFormatted: format(value),
    dir: 1,
    tick: 0,
  });

  useEffect(() => {
    if (value === prevValueRef.current) return;
    const prev = prevValueRef.current;
    const dir: 1 | -1 = value > prev ? 1 : -1;
    const nextStr = format(value);
    const prevStr = format(prev).padStart(nextStr.length, " ");
    prevValueRef.current = value;
    setRenderState((s) => ({
      formatted: nextStr,
      prevFormatted: prevStr,
      dir,
      tick: s.tick + 1,
    }));
  }, [value, format]);

  const chars = [...renderState.formatted];
  const prevChars = [...renderState.prevFormatted.padStart(chars.length, " ")];

  return (
    <span
      className={`t-odo ${className}`}
      style={{ "--odo-dir": renderState.dir } as React.CSSProperties}
    >
      {chars.map((ch, idx) => {
        const isDigit = /\d/.test(ch);
        const changed = isDigit && ch !== prevChars[idx] && renderState.tick > 0;
        return (
          <span key={`${idx}-${changed ? renderState.tick : "static"}`} className="t-odo-slot">
            <span className="t-odo-digit" data-rolling={changed ? "true" : "false"}>
              {ch}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * 3. Paired Slide-Over Drawer with coordinated open AND close choreography,
 *    Escape handling, body scroll lock, and accessible header.
 */
interface SlideDrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  headerLead?: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
}

export function SlideDrawer({
  open,
  onClose,
  title,
  subtitle,
  headerLead,
  maxWidthClass = "max-w-xl",
  children,
}: SlideDrawerProps) {
  const [prevOpen, setPrevOpen] = useState(open);
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<"closed" | "entering" | "open" | "closing">(
    open ? "open" : "closed"
  );

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setMounted(true);
      setPhase("entering");
    } else if (mounted) {
      setPhase("closing");
    }
  }

  useEffect(() => {
    if (phase === "entering") {
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setPhase("open"));
      });
      return () => cancelAnimationFrame(raf);
    }
    if (phase === "closing") {
      const timer = window.setTimeout(() => {
        setMounted(false);
        setPhase("closed");
      }, 210);
      return () => window.clearTimeout(timer);
    }
  }, [phase]);

  useEffect(() => {
    if (!mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mounted, onClose]);

  if (!mounted) return null;

  const visualState = phase === "open" ? "open" : "closing";

  return (
    <div
      onClick={onClose}
      data-state={visualState}
      className="t-backdrop fixed inset-0 z-[var(--z-drawer-backdrop)] bg-black/55 backdrop-blur-[2px] flex justify-end"
    >
      <aside
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        data-state={visualState}
        className={`t-drawer relative z-[var(--z-drawer)] w-full ${maxWidthClass} h-full bg-[var(--bg-panel)] border-l border-[var(--border-subtle)] flex flex-col overflow-hidden shadow-[var(--shadow-float)]`}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {headerLead}
            <div className="min-w-0">
              <div className="font-display text-base sm:text-lg font-bold text-[var(--ink-primary)] truncate">
                {title}
              </div>
              {subtitle && (
                <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {subtitle}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="t-press w-8 h-8 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] shrink-0"
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </button>
        </div>

        {children}
      </aside>
    </div>
  );
}

/**
 * 4. Confirm-in-Place Button: transitions icon + label right on the button
 *    that caused the action (ui-animation "Confirm in place, not in a corner").
 */
interface ConfirmButtonProps {
  onClick: () => void | Promise<void>;
  idleIcon: ReactNode;
  confirmIcon: ReactNode;
  idleLabel: ReactNode;
  confirmLabel: ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
  holdMs?: number;
}

export function ConfirmButton({
  onClick,
  idleIcon,
  confirmIcon,
  idleLabel,
  confirmLabel,
  variant = "primary",
  className = "",
  holdMs = 1700,
}: ConfirmButtonProps) {
  const [confirmed, setConfirmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    await onClick();
    setConfirmed(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setConfirmed(false);
    }, holdMs);
  };

  const baseColors =
    variant === "primary"
      ? confirmed
        ? "bg-[var(--emerald)] text-black border border-transparent"
        : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] border border-transparent"
      : confirmed
        ? "bg-[var(--emerald-soft)] text-[var(--emerald)] border border-[var(--emerald)]/40"
        : "bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)]";

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`t-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold ${baseColors} ${className}`}
    >
      <span className="t-icon-swap">
        <span data-active={confirmed ? "false" : "true"}>{idleIcon}</span>
        <span data-active={confirmed ? "true" : "false"}>{confirmIcon}</span>
      </span>
      <span>{confirmed ? confirmLabel : idleLabel}</span>
    </button>
  );
}
