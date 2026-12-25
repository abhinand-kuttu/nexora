import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  leftIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 border border-blue-500/20 dark:border-blue-400/20",
  secondary:
    "bg-slate-100 text-slate-900 border border-slate-200 hover:bg-slate-200/80 hover:border-slate-300 dark:bg-[#162038] dark:text-slate-100 dark:border-slate-700/70 dark:hover:bg-[#1d2a48] dark:hover:border-slate-600",
  outline:
    "bg-white/80 text-slate-700 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-400 dark:bg-transparent dark:text-slate-200 dark:border-slate-700/80 dark:hover:bg-slate-800/60 dark:hover:border-slate-500 dark:hover:text-white",
  ghost:
    "bg-transparent text-slate-600 border border-transparent hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white",
  danger:
    "bg-rose-600 text-white border border-rose-500/30 hover:bg-rose-500 shadow-md shadow-rose-600/20 dark:bg-rose-600/90 dark:border-rose-400/30 dark:shadow-lg dark:shadow-rose-950/40",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-10 px-4 text-sm rounded-xl gap-2",
  lg: "h-11 px-5 text-sm rounded-xl gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  isLoading = false,
  loadingText,
  leftIcon,
  children,
  className = "",
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center font-medium transition-all duration-200 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#060913] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          <span>{loadingText ?? children}</span>
        </>
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          {children}
        </>
      )}
    </button>
  );
}
