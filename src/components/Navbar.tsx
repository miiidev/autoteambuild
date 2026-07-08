import { useEffect, type RefObject } from "react";
import IconButton from "@mui/material/IconButton";
import LightModeRoundedIcon from "@mui/icons-material/LightModeRounded";
import DarkModeRoundedIcon from "@mui/icons-material/DarkModeRounded";
import { animate } from "animejs";

interface NavbarProps {
  isDark: boolean;
  toggleTheme: () => void;
  navbarRef: RefObject<HTMLElement | null>;
  isNavbarVisible: boolean;
  themeButtonRef?: RefObject<HTMLButtonElement | null>;
}

export default function Navbar({ isDark, toggleTheme, navbarRef, isNavbarVisible, themeButtonRef }: NavbarProps) {
  useEffect(() => {
    if (navbarRef.current) {
      animate(navbarRef.current, {
        translateY: isNavbarVisible ? 0 : -110,
        duration: 350,
        easing: "easeOutQuad",
      });
    }
  }, [isNavbarVisible, navbarRef]);

  useEffect(() => {
    if (themeButtonRef?.current) {
      animate(themeButtonRef.current, {
        rotate: isDark ? [-180, 0] : [180, 0],
        scale: [0.5, 1],
        duration: 600,
        easing: "easeOutBack",
      });
    }
  }, [isDark, themeButtonRef]);

  return (
    <nav ref={navbarRef} className="sticky top-4 z-40 px-4 sm:px-6 will-change-transform">
      <div className={`max-w-7xl mx-auto flex justify-between items-center gap-4 backdrop-blur-lg rounded-full shadow-lg shadow-slate-900/5 px-4 py-2.5 sm:px-5 border ${isDark ? "bg-slate-900/80 border-slate-800/80" : "bg-white/80 border-slate-200/70"}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-base shrink-0">
            <img src="/pokeball.svg" alt="pokeball icon" className={isDark ? "brightness-90" : ""} />
          </div>
          <span className={`text-base sm:text-lg font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
            autoteambuild
          </span>
        </div>

        <IconButton
          ref={themeButtonRef}
          onClick={toggleTheme}
          aria-label="Toggle dark mode"
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          size="small"
          sx={{
            width: 36,
            height: 36,
            borderRadius: "9999px",
            backgroundColor: isDark ? "#1e293b" : "#f1f5f9",
            color: isDark ? "#facc15" : "#475569",
            transition: "background-color 0.2s, color 0.2s",
            "&:hover": { backgroundColor: isDark ? "#334155" : "#e2e8f0" },
          }}
        >
          {isDark ? <LightModeRoundedIcon fontSize="small" /> : <DarkModeRoundedIcon fontSize="small" />}
        </IconButton>
      </div>
    </nav>
  );
}
