import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

type AlertVariant = "info" | "success" | "warning" | "error";

const ALERT_STYLES: Record<
  AlertVariant,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: "border-blue-500/30 bg-blue-500/10 text-blue-100",
    iconColor: "text-blue-400",
    Icon: Info,
  },
  success: {
    container: "border-emerald-500/30 bg-emerald-500/10 text-emerald-100",
    iconColor: "text-emerald-400",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-500/30 bg-amber-500/10 text-amber-100",
    iconColor: "text-amber-400",
    Icon: TriangleAlert,
  },
  error: {
    container: "border-rose-500/35 bg-rose-500/10 text-rose-100",
    iconColor: "text-rose-400",
    Icon: AlertCircle,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  className = "",
}: {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const { container, iconColor, Icon } = ALERT_STYLES[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${container} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="space-y-0.5 leading-relaxed">
        {title && <p className="font-semibold text-white">{title}</p>}
        <div className="text-xs leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
}
