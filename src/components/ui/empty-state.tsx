import type { ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  description,
  action,
  badge,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-[#0B1222]/60 px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700/70 bg-[#141E36] text-blue-400 shadow-inner">
        {icon}
      </div>
      {badge && <div className="mb-2.5">{badge}</div>}
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-400">
        {description}
      </p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
