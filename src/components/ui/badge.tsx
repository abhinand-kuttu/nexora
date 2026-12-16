import type { ReactNode } from "react";

export type BadgeVariant =
  | "default"
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "demo";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-slate-800/90 text-slate-300 border-slate-700/80",
  brand: "bg-blue-500/15 text-blue-300 border-blue-400/25",
  success: "bg-emerald-500/15 text-emerald-300 border-emerald-400/25",
  warning: "bg-amber-500/15 text-amber-300 border-amber-400/25",
  danger: "bg-rose-500/15 text-rose-300 border-rose-400/25",
  demo: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
};

export function Badge({
  variant = "default",
  children,
  className = "",
}: {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${BADGE_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
