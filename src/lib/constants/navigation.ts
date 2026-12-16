import type { NavItem } from "@/types/nexora";

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard",
    icon: "layout-dashboard",
    description: "Operational KPIs & workspace summary",
  },
  {
    id: "customers",
    label: "Customers",
    href: "/dashboard/customers",
    icon: "users",
    badge: "Phase 2",
    description: "Customer profiles, vehicles & loyalty",
  },
  {
    id: "services",
    label: "Services",
    href: "/dashboard/services",
    icon: "sparkles",
    badge: "Phase 2",
    description: "Wash packages, detailing & pricing",
  },
  {
    id: "bookings",
    label: "Bookings",
    href: "/dashboard/bookings",
    icon: "calendar-clock",
    badge: "Phase 2",
    description: "Bay scheduling & queue management",
  },
  {
    id: "payments",
    label: "Payments",
    href: "/dashboard/payments",
    icon: "credit-card",
    badge: "Phase 2",
    description: "Invoices, settlements & receipts",
  },
  {
    id: "reports",
    label: "Reports",
    href: "/dashboard/reports",
    icon: "bar-chart-3",
    badge: "Phase 2",
    description: "Daily analytics & WhatsApp summaries",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/dashboard/settings",
    icon: "settings",
    description: "Business profile, account & notifications",
  },
];

export const SETTINGS_TABS = [
  {
    id: "business",
    label: "Business Profile",
    href: "/dashboard/settings",
    description: "Company identity, category & address",
  },
  {
    id: "account",
    label: "Account Details",
    href: "/dashboard/settings/account",
    description: "Owner credentials, profile & security",
  },
  {
    id: "notifications",
    label: "Notification Preferences",
    href: "/dashboard/settings/notifications",
    description: "Email alerts & WhatsApp daily report structure",
  },
] as const;
