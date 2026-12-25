import { CalendarCheck, ClockAlert, DollarSign, Users } from "lucide-react";
import type { DemoMetricCard } from "@/types/nexora";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

function MetricIcon({ icon }: { icon: DemoMetricCard["icon"] }) {
  switch (icon) {
    case "users":
      return <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    case "dollar-sign":
      return <DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
    case "clock-alert":
      return <ClockAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    case "calendar-check":
      return <CalendarCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />;
  }
}

export function KpiCard({ metric }: { metric: DemoMetricCard }) {
  const deltaBadgeVariant =
    metric.deltaType === "positive"
      ? "success"
      : metric.deltaType === "warning"
      ? "warning"
      : "brand";

  return (
    <Card className="group hover:border-slate-300 dark:hover:border-slate-600/80 transition-all duration-200">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{metric.label}</p>
              <Badge variant="demo" className="px-1.5 py-0 text-[10px]">
                Demo
              </Badge>
            </div>
            <p className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {metric.value}
            </p>
          </div>

          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34] transition-transform duration-200 group-hover:scale-105">
            <MetricIcon icon={metric.icon} />
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-800/70">
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{metric.subtitle}</span>
          <Badge variant={deltaBadgeVariant} className="shrink-0 tabular-nums">
            {metric.delta}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
