import LightModeRoundedIcon from "@mui/icons-material/LightModeRounded";
import DarkModeRoundedIcon from "@mui/icons-material/DarkModeRounded";
import FileUploadRoundedIcon from "@mui/icons-material/FileUploadRounded";
import BookmarkBorderRoundedIcon from "@mui/icons-material/BookmarkBorderRounded";
import SensorsRoundedIcon from "@mui/icons-material/SensorsRounded";
import { RollingNumber, SegmentedControl } from "./ui/MotionPrimitives";
import { useTeamStore } from "../store/useTeamStore";
import type { SpreadFormat } from "../types/pokemon";

interface NavbarProps {
  isDark: boolean;
  toggleTheme: () => void;
  onOpenImport: () => void;
  onOpenVault: () => void;
}

const SPREAD_OPTIONS: { value: SpreadFormat; label: string }[] = [
  { value: "champions", label: "32-PT" },
  { value: "showdown", label: "252 EV" },
];

export default function Navbar({
  isDark,
  toggleTheme,
  onOpenImport,
  onOpenVault,
}: NavbarProps) {
  const boxCount = useTeamStore((s) => s.sandboxBox.length);
  const spreadFormat = useTeamStore((s) => s.spreadFormat);
  const setSpreadFormat = useTeamStore((s) => s.setSpreadFormat);
  const savedCount = useTeamStore((s) => s.savedTeams.length);
  const backendHealth = useTeamStore((s) => s.backendHealth);
  const refreshBackendHealth = useTeamStore((s) => s.refreshBackendHealth);

  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]/92 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
        {/* Brand Lockup */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
            <img src="/pokeball.svg" alt="autoteambuild mark" className="w-5 h-5" />
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              autoteambuild
            </span>
            <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider bg-[var(--bg-elevated)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]">
              50-Slot Synergy Synthesizer
            </span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Live Rolling Box Capacity Pill */}
          <div
            title={`${boxCount} of 50 Pokémon slots filled`}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[11px] tabular-nums"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full transition-colors duration-200 ${
                boxCount >= 6 ? "bg-[var(--emerald)]" : "bg-[var(--ink-muted)]"
              }`}
            />
            <span className="text-[var(--ink-muted)]">BOX</span>
            <span className="font-bold text-[var(--ink-primary)] inline-flex items-baseline">
              <RollingNumber value={boxCount} />
              <span className="text-[var(--ink-muted)] font-normal">/50</span>
            </span>
          </div>

          {/* Sliding Segmented Toggle: Champions 32-pt vs Showdown 252 EV */}
          <div title="Switch between Pokémon Champions Stat Points (0-32) and Classic Showdown EVs (0-252)">
            <SegmentedControl
              ariaLabel="Stat spread format"
              size="sm"
              accentActive
              options={SPREAD_OPTIONS}
              value={spreadFormat}
              onChange={setSpreadFormat}
            />
          </div>

          {/* Engine Telemetry Pill */}
          <button
            type="button"
            onClick={() => refreshBackendHealth()}
            title={
              backendHealth.online
                ? `FastAPI RL + Beam Engine online (${backendHealth.rlModelLoaded ? "MaskablePPO active" : "Beam Search active"}). Click to re-check.`
                : "FastAPI offline; using built-in Local Beam Engine. Click to retry FastAPI connection."
            }
            className="t-press hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-secondary)]"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                backendHealth.online ? "bg-[var(--emerald)]" : "bg-[var(--gold)]"
              }`}
            />
            <SensorsRoundedIcon sx={{ fontSize: 14 }} />
            <span>
              {backendHealth.online
                ? backendHealth.rlModelLoaded
                  ? "RL + Beam"
                  : "Beam API"
                : "Local Engine"}
            </span>
          </button>

          {/* Import Box */}
          <button
            type="button"
            onClick={onOpenImport}
            className="t-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <FileUploadRoundedIcon sx={{ fontSize: 15 }} />
            <span className="hidden md:inline">Import Box</span>
          </button>

          {/* Team Vault */}
          <button
            type="button"
            onClick={onOpenVault}
            className="t-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <BookmarkBorderRoundedIcon sx={{ fontSize: 15 }} />
            <span className="hidden md:inline">Vault</span>
            {savedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10px] font-bold tabular-nums">
                <RollingNumber value={savedCount} />
              </span>
            )}
          </button>

          {/* Theme Switch with Cross-Blur Icon Swap */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            title={isDark ? "Switch to light theme" : "Switch to dark theme"}
            className="t-press w-8 h-8 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <span className="t-icon-swap">
              <span data-active={isDark ? "true" : "false"}>
                <LightModeRoundedIcon sx={{ fontSize: 17 }} />
              </span>
              <span data-active={isDark ? "false" : "true"}>
                <DarkModeRoundedIcon sx={{ fontSize: 17 }} />
              </span>
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
