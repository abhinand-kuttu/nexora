import type { NavItem } from "@/types/nexora";

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard",
    icon: "layout-dashboard",
    description: "Live operational analytics & workspace summary",
  },
  {
    id: "customers",
    label: "Customers",
    href: "/dashboard/customers",
    icon: "users",
    description: "Customer profiles, vehicles & visit history",
  },
  {
    id: "services",
    label: "Services",
    href: "/dashboard/services",
    icon: "sparkles",
    description: "Wash packages, pricing & active catalog",
  },
  {
    id: "bookings",
    label: "Bookings",
    href: "/dashboard/bookings",
    icon: "calendar-clock",
    description: "Appointment scheduling & status workflow",
  },
  {
    id: "payments",
    label: "Payments",
    href: "/dashboard/payments",
    icon: "credit-card",
    description: "Partial & full collections, balances & history",
  },
  {
    id: "marketing",
    label: "Marketing",
    href: "/dashboard/marketing",
    icon: "megaphone",
    description: "14-day customer retention & WhatsApp offers",
  },
  {
    id: "billing",
    label: "WhatsApp Billing",
    href: "/dashboard/billing",
    icon: "wallet",
    description: "Recharge wallet, usage ledger & subscription plan",
  },
  {
    id: "reports",
    label: "Reports",
    href: "/dashboard/reports",
    icon: "bar-chart-3",
    description: "Revenue vs. collections breakdown",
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
    description: "Email alerts & workspace notification toggles",
  },
  {
    id: "whatsapp",
    label: "WhatsApp Reports",
    href: "/dashboard/settings/whatsapp",
    description: "Automated weekly WhatsApp owner report schedule & delivery",
  },
] as const;
