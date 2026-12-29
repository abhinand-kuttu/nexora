import {
  BarChart3,
  CalendarClock,
  CreditCard,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Settings,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import type { SidebarIconName } from "@/types/nexora";

export function NavIcon({
  name,
  className = "h-4 w-4",
}: {
  name: SidebarIconName;
  className?: string;
}) {
  switch (name) {
    case "layout-dashboard":
      return <LayoutDashboard className={className} />;
    case "users":
      return <Users className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "calendar-clock":
      return <CalendarClock className={className} />;
    case "credit-card":
      return <CreditCard className={className} />;
    case "bar-chart-3":
      return <BarChart3 className={className} />;
    case "megaphone":
      return <Megaphone className={className} />;
    case "message-square":
      return <MessageSquare className={className} />;
    case "wallet":
      return <Wallet className={className} />;
    case "settings":
      return <Settings className={className} />;
  }
}
