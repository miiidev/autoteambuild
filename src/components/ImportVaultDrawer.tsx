import { useState } from "react";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import PokemonSprite from "./PokemonSprite";
import { ConfirmButton, SlideDrawer } from "./ui/MotionPrimitives";
import { useTeamStore } from "../store/useTeamStore";

interface ImportVaultDrawerProps {
  openDrawer: "import" | "vault" | null;
  onClose: () => void;
}

const SAMPLE_BOX_LIST = `Incineroar, Sinistcha, Whimsicott, Pelipper, Archaludon, Swampert, Charizard, Torkoal, Garchomp, Farigiraf, Mawile, Kingambit, Sneasler, Raichu`;

export default function ImportVaultDrawer({ openDrawer, onClose }: ImportVaultDrawerProps) {
  const [pasteText, setPasteText] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);

  const importBoxFromText = useTeamStore((s) => s.importBoxFromText);
  const savedTeams = useTeamStore((s) => s.savedTeams);
  const deleteSavedTeam = useTeamStore((s) => s.deleteSavedTeam);
  const loadSavedTeamIntoStage = useTeamStore((s) => s.loadSavedTeamIntoStage);
  const copyTeamToClipboard = useTeamStore((s) => s.copyTeamToClipboard);

  // Preserve active mode in state during 200ms close animation
  const [cachedMode, setCachedMode] = useState<"import" | "vault">(openDrawer || "import");
  if (openDrawer && openDrawer !== cachedMode) {
    setCachedMode(openDrawer);
  }
  const activeMode = openDrawer || cachedMode;

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    const res = importBoxFromText(pasteText, !replaceExisting);
    if (res.count > 0) {
      setPasteText("");
      onClose();
    }
  };

  return (
    <SlideDrawer
      open={Boolean(openDrawer)}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      title={
        activeMode === "import"
          ? "Import Pokémon into Box (Max 50)"
          : "Saved Team Vault"
      }
      subtitle={
        activeMode === "import"
          ? "Paste a comma/newline list of species or multiple Showdown sets."
          : `${savedTeams.length} saved 6-Pokémon combinations persisted locally.`
      }
    >
      {activeMode === "import" ? (
        <form onSubmit={handleImportSubmit} className="flex-1 flex flex-col p-5 gap-4 overflow-y-auto thin-scroll">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="paste-input" className="text-xs font-semibold text-[var(--ink-secondary)]">
              Pokémon Names or Showdown Paste
            </label>
            <button
              type="button"
              onClick={() => setPasteText(SAMPLE_BOX_LIST)}
              className="t-press text-[11px] font-semibold text-[var(--accent)] hover:underline"
            >
              Insert 14-Pokémon Sample Box
            </button>
          </div>

          <textarea
            id="paste-input"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={SAMPLE_BOX_LIST}
            rows={11}
            className="flex-1 w-full rounded-lg p-3 font-mono text-xs bg-[var(--bg-subtle)] border border-[var(--border-subtle)] focus:border-[var(--accent)] outline-none text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/55 resize-none"
          />

          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] select-none cursor-pointer">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="accent-[var(--accent)] rounded"
            />
            <span>Replace current box contents instead of appending</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="t-press px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!pasteText.trim()}
              className="t-press px-4 py-2 rounded-lg text-xs font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[var(--accent-ink)]"
            >
              Add to 50-Slot Box
            </button>
          </div>
        </form>
      ) : (
        <div className="flex-1 overflow-y-auto p-5 space-y-3 thin-scroll">
          {savedTeams.length === 0 ? (
            <div className="p-8 rounded-lg border border-dashed border-[var(--border-subtle)] text-center space-y-1.5">
              <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                Your Team Vault is empty
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Click "Save Team" on any synthesized combination to keep and compare lineups across sessions.
              </p>
            </div>
          ) : (
            savedTeams.map((saved) => (
              <div
                key={saved.id}
                className="p-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--ink-primary)]">{saved.label}</h3>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                      Score {saved.strategy.score.toFixed(1)} ·{" "}
                      {new Date(saved.savedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSavedTeam(saved.id)}
                    aria-label="Delete saved team"
                    className="t-press p-1 rounded text-[var(--ink-muted)] hover:text-[var(--danger)]"
                  >
                    <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                  {saved.strategy.team.map((m) => (
                    <div
                      key={m.name}
                      title={`${m.activeForm || m.name} @ ${m.build.item}`}
                      className="h-11 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center"
                    >
                      <PokemonSprite
                        displayName={m.activeForm || m.name}
                        className="max-h-9 max-w-9 object-contain"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <ConfirmButton
                    variant="secondary"
                    onClick={() => copyTeamToClipboard(saved.strategy)}
                    idleIcon={<ContentCopyRoundedIcon sx={{ fontSize: 13 }} />}
                    confirmIcon={<CheckRoundedIcon sx={{ fontSize: 13 }} />}
                    idleLabel="Copy Paste"
                    confirmLabel="Copied!"
                    className="!px-2.5 !py-1.5 !text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      loadSavedTeamIntoStage(saved);
                      onClose();
                    }}
                    className="t-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)]"
                  >
                    <PlayArrowRoundedIcon sx={{ fontSize: 14 }} />
                    Inspect Combination
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </SlideDrawer>
  );
}
