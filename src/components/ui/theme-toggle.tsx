"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`group inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0E1528] dark:text-slate-300 dark:shadow-none dark:hover:border-slate-600 dark:hover:bg-[#162038] dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 cursor-pointer ${className}`}
    >
      {isDark ? (
        <Sun
          className="h-4 w-4 text-amber-400 transition-transform duration-200 group-hover:rotate-12"
          aria-hidden="true"
        />
      ) : (
        <Moon
          className="h-4 w-4 text-slate-700 transition-transform duration-200 group-hover:-rotate-12"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
