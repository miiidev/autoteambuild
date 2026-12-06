import { useCallback, useEffect, useState } from "react";

export function useTheme() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("autoteambuild-theme");
      if (saved === "light") return false;
      if (saved === "dark") return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  useEffect(() => {
    const theme = isDark ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("autoteambuild-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme-switching", "true");
    setIsDark((prev) => {
      const next = !prev;
      root.setAttribute("data-theme", next ? "dark" : "light");
      return next;
    });
    requestAnimationFrame(() => {
      void document.body.offsetHeight;
      requestAnimationFrame(() => {
        root.removeAttribute("data-theme-switching");
      });
    });
  }, []);

  return { isDark, toggleTheme };
}
