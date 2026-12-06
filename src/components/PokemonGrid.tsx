import { useEffect, useMemo, useRef, useState } from "react";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import KeyboardReturnRoundedIcon from "@mui/icons-material/KeyboardReturnRounded";
import PokemonSprite from "./PokemonSprite";
import { TYPE_COLORS } from "../constants/typeColors";
import { ALL_TYPES, CATALOG, type PType } from "../lib/dex";
import { useTeamStore } from "../store/useTeamStore";

const ROLE_FILTERS = [
  "All",
  "In Box",
  "Fake Out",
  "Tailwind",
  "Trick Room",
  "Intimidate",
  "Redirect",
  "Pivot",
  "Wide Guard",
  "Mega",
] as const;

type SortMode = "meta" | "speed" | "bst" | "name";

export default function PokemonGrid() {
  const lockedPokemon = useTeamStore((s) => s.lockedPokemon);
  const sandboxBox = useTeamStore((s) => s.sandboxBox);
  const toggleBoxPokemon = useTeamStore((s) => s.toggleBoxPokemon);

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_FILTERS)[number]>("All");
  const [typeFilter, setTypeFilter] = useState<PType | null>(null);
  const [sortBy, setSortBy] = useState<SortMode>("meta");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Global "/" shortcut to jump straight to search without touching mouse
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = CATALOG.list.filter((p) => {
      if (roleFilter === "In Box" && !sandboxBox.includes(p.name)) return false;
      if (roleFilter === "Mega" && !p.hasMega) return false;
      if (
        roleFilter !== "All" &&
        roleFilter !== "In Box" &&
        roleFilter !== "Mega" &&
        !p.roles.includes(roleFilter)
      ) {
        return false;
      }
      if (
        typeFilter &&
        !p.effectiveTypes.some((t) => t.toLowerCase() === typeFilter.toLowerCase()) &&
        !p.types.some((t) => t.toLowerCase() === typeFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.topAbility.toLowerCase().includes(q) ||
        p.topItem.toLowerCase().includes(q) ||
        p.roles.some((r) => r.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === "meta") return b.metaScore - a.metaScore || a.name.localeCompare(b.name);
      if (sortBy === "speed") return b.trueBaseStats.speed - a.trueBaseStats.speed || b.metaScore - a.metaScore;
      if (sortBy === "bst") return b.bst - a.bst || b.metaScore - a.metaScore;
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [searchQuery, roleFilter, typeFilter, sortBy, sandboxBox]);

  const topSearchMatch = searchQuery.trim().length > 0 ? filteredRoster[0] || null : null;
  const hasActiveFilters = searchQuery.trim().length > 0 || roleFilter !== "All" || typeFilter !== null;

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && topSearchMatch) {
      e.preventDefault();
      toggleBoxPokemon(topSearchMatch.name);
      searchInputRef.current?.select();
    } else if (e.key === "Escape" && searchQuery) {
      e.preventDefault();
      setSearchQuery("");
    }
  };

  return (
    <section className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-[var(--shadow-panel)] flex flex-col h-[640px] overflow-hidden">
      {/* Header + Search */}
      <div className="p-4 border-b border-[var(--border-subtle)] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ink-primary)]">
              Champions Roster Index
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)] font-mono tabular-nums">
              {filteredRoster.length}/{CATALOG.list.length} species · Click or press Enter to add to Box
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setRoleFilter("All");
                  setTypeFilter(null);
                }}
                className="t-press px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)]"
              >
                Reset
              </button>
            )}
            <label htmlFor="roster-sort" className="text-[11px] text-[var(--ink-muted)] hidden sm:inline">
              Sort
            </label>
            <select
              id="roster-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="meta">Meta Rank</option>
              <option value="speed">Base Speed</option>
              <option value="bst">Base Stat Total</option>
              <option value="name">Alphabetical</option>
            </select>
          </div>
        </div>

        {/* Search Input with "/" Shortcut & Enter-to-Add Affordance */}
        <div className="relative flex items-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] focus-within:border-[var(--accent)] focus-within:bg-[var(--bg-panel)] px-3 py-2 transition-colors duration-150">
          <SearchRoundedIcon sx={{ fontSize: 17 }} className="text-[var(--ink-muted)] mr-2 shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search Pokémon by species, role, ability, or item"
            placeholder="Search species, role, ability, or item..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="w-full text-xs bg-transparent outline-none text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
          {topSearchMatch ? (
            <div className="flex items-center gap-1.5 shrink-0 ml-2">
              <button
                type="button"
                onClick={() => toggleBoxPokemon(topSearchMatch.name)}
                className="t-press hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10px] font-semibold"
              >
                <KeyboardReturnRoundedIcon sx={{ fontSize: 11 }} />
                <span>
                  {sandboxBox.includes(topSearchMatch.name) ? "Remove" : "Add"} {topSearchMatch.name}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="t-press p-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <CloseRoundedIcon sx={{ fontSize: 15 }} />
              </button>
            </div>
          ) : searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="t-press p-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <CloseRoundedIcon sx={{ fontSize: 15 }} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--ink-muted)] shrink-0">
              /
            </kbd>
          )}
        </div>

        {/* Role Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 thin-scroll">
          {ROLE_FILTERS.map((rf) => {
            const active = roleFilter === rf;
            const label = rf === "In Box" ? `In Box (${sandboxBox.length})` : rf;
            return (
              <button
                key={rf}
                type="button"
                onClick={() => setRoleFilter(rf)}
                className={`t-press px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap border ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]"
                    : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Compact 18-Type Filter Row */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 thin-scroll">
          <button
            type="button"
            onClick={() => setTypeFilter(null)}
            className={`t-press px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase shrink-0 border ${
              typeFilter === null
                ? "bg-[var(--ink-primary)] text-[var(--bg-panel)] border-[var(--ink-primary)]"
                : "bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]"
            }`}
          >
            All
          </button>
          {ALL_TYPES.map((t) => {
            const tc = TYPE_COLORS[t];
            const isSelected = typeFilter === t;
            return (
              <button
                key={t}
                type="button"
                title={`Filter ${t}-type`}
                aria-pressed={isSelected}
                onClick={() => setTypeFilter(isSelected ? null : t)}
                className={`t-press w-6 h-6 rounded flex items-center justify-center shrink-0 border ${
                  tc.bg
                } ${
                  isSelected
                    ? "ring-2 ring-[var(--ink-primary)] opacity-100 border-white/60"
                    : typeFilter === null
                      ? "opacity-85 hover:opacity-100 border-transparent"
                      : "opacity-30 hover:opacity-75 border-transparent"
                }`}
              >
                <img src={tc.icon} alt={t} className="w-3.5 h-3.5 brightness-0 invert" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Roster Grid */}
      <div className="flex-1 overflow-y-auto p-3.5 thin-scroll">
        {filteredRoster.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-[var(--border-subtle)] rounded-lg">
            <p className="text-xs font-semibold text-[var(--ink-secondary)]">
              {roleFilter === "In Box" && sandboxBox.length === 0
                ? "Your 50-Pokémon Box is currently empty"
                : "No Pokémon match the active filters"}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)] mt-1 max-w-xs">
              {roleFilter === "In Box" && sandboxBox.length === 0
                ? "Switch back to All species to pick 6 to 50 Pokémon for combination synthesis."
                : "Clear search, role, or type filters to browse all 235 Champions species."}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setRoleFilter("All");
                setTypeFilter(null);
              }}
              className="t-press mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              Show All Species
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {filteredRoster.map((p) => {
              const inBox = sandboxBox.includes(p.name);
              const isLocked = lockedPokemon.includes(p.name);

              const tierBadgeStyle =
                p.tier === "S"
                  ? "text-[var(--accent)] bg-[var(--accent-soft)]"
                  : p.tier === "A"
                    ? "text-[var(--gold)] bg-[var(--gold-soft)]"
                    : p.tier === "B"
                      ? "text-[var(--emerald)] bg-[var(--emerald-soft)]"
                      : "text-[var(--ink-muted)] bg-[var(--bg-subtle)]";

              return (
                <button
                  key={p.name}
                  type="button"
                  aria-pressed={inBox}
                  onClick={() => toggleBoxPokemon(p.name)}
                  className={`t-card relative rounded-lg p-2.5 border text-left flex flex-col justify-between h-28 select-none ${
                    isLocked
                      ? "bg-[var(--gold-soft)]/50 border-[var(--gold)]"
                      : inBox
                        ? "bg-[var(--accent-soft)]/45 border-[var(--accent)]"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)]"
                  }`}
                >
                  {/* Top Row: Meta Tier + Speed / In-Box Indicator */}
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${tierBadgeStyle}`}>
                      {p.tier}
                    </span>

                    {isLocked ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--gold)] text-black font-mono text-[9px] font-bold">
                        <LockRoundedIcon sx={{ fontSize: 10 }} />
                        PIN
                      </span>
                    ) : inBox ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-[9px] font-bold">
                        <CheckRoundedIcon sx={{ fontSize: 10 }} />
                        BOX
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                        {p.trueBaseStats.speed}
                      </span>
                    )}
                  </div>

                  {/* Sprite (Strictly static on hover per anti-slop rules) */}
                  <div className="h-12 flex items-center justify-center my-0.5 w-full pointer-events-none">
                    <PokemonSprite displayName={p.name} className="max-h-12 object-contain" />
                  </div>

                  {/* Name & Type Pips */}
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="text-[11px] font-semibold text-[var(--ink-primary)] truncate">
                      {p.name}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {p.types.map((t) => {
                        const tc = TYPE_COLORS[t] || TYPE_COLORS.Normal;
                        return (
                          <span
                            key={t}
                            className={`w-3.5 h-3.5 rounded-sm flex items-center justify-center ${tc.bg}`}
                          >
                            <img src={tc.icon} alt={t} className="w-2.5 h-2.5 brightness-0 invert" />
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
