import type {
  BusinessCategoryRow,
  BusinessMemberRole,
  BusinessMemberRow,
  BusinessRow,
  NotificationPreferencesRow,
  ProfileRow,
} from "./database";

export interface BusinessWithCategory extends BusinessRow {
  category: BusinessCategoryRow | null;
}

export interface MembershipWithBusiness extends BusinessMemberRow {
  business: BusinessWithCategory;
}

export interface WorkspaceContext {
  user: {
    id: string;
    email: string;
  };
  profile: ProfileRow;
  memberships: MembershipWithBusiness[];
  activeMembership: MembershipWithBusiness;
  activeBusiness: BusinessWithCategory;
  activeRole: BusinessMemberRole;
  notificationPreferences: NotificationPreferencesRow | null;
}

export interface ActionResult<T = undefined> {
  success: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  data?: T;
}

export type SidebarIconName =
  | "layout-dashboard"
  | "users"
  | "sparkles"
  | "calendar-clock"
  | "credit-card"
  | "bar-chart-3"
  | "settings";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: SidebarIconName;
  badge?: string;
  description: string;
}

export interface DemoMetricCard {
  id: string;
  label: string;
  value: string;
  delta: string;
  deltaType: "positive" | "warning" | "neutral";
  subtitle: string;
  icon: "users" | "dollar-sign" | "clock-alert" | "calendar-check";
}

export interface DemoActivityItem {
  id: string;
  customer: string;
  vehicle: string;
  service: string;
  bay: string;
  time: string;
  amount: string;
  status: "completed" | "in_progress" | "pending_payment" | "scheduled";
}
