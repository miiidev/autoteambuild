import { useEffect, useState } from "react";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import InfoRoundedIcon from "@mui/icons-material/InfoRounded";
import WarningRoundedIcon from "@mui/icons-material/WarningRounded";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { useTeamStore, type ToastItem } from "../store/useTeamStore";

function ToastRow({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleClose = () => {
    setOpen(false);
    window.setTimeout(() => onDismiss(item.id), 180);
  };

  const icon =
    item.tone === "success" ? (
      <CheckCircleRoundedIcon sx={{ fontSize: 16 }} className="text-[var(--emerald)] shrink-0" />
    ) : item.tone === "warning" ? (
      <WarningRoundedIcon sx={{ fontSize: 16 }} className="text-[var(--gold)] shrink-0" />
    ) : item.tone === "error" ? (
      <ErrorRoundedIcon sx={{ fontSize: 16 }} className="text-[var(--danger)] shrink-0" />
    ) : (
      <InfoRoundedIcon sx={{ fontSize: 16 }} className="text-[var(--sky)] shrink-0" />
    );

  return (
    <div
      data-open={open ? "true" : "false"}
      className="t-toast pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-[var(--shadow-float)] text-xs text-[var(--ink-primary)]"
    >
      <div className="flex items-center gap-2 min-w-0">
        {icon}
        <span className="font-medium leading-snug">{item.message}</span>
      </div>
      <button
        type="button"
        onClick={handleClose}
        aria-label="Dismiss notification"
        className="t-press p-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)] shrink-0"
      >
        <CloseRoundedIcon sx={{ fontSize: 14 }} />
      </button>
    </div>
  );
}

export default function ToastViewport() {
  const toasts = useTeamStore((s) => s.toasts);
  const dismissToast = useTeamStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[var(--z-toast)] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((t) => (
        <ToastRow key={t.id} item={t} onDismiss={dismissToast} />
      ))}
    </div>
  );
}
