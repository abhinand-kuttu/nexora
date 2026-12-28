import type { NavItem } from "@/types/nexora";

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Home",
    href: "/dashboard",
    icon: "layout-dashboard",
    description: "Today's bookings, cash collected & quick actions",
    section: "daily",
  },
  {
    id: "customers",
    label: "Customers & Bookings",
    href: "/dashboard/customers",
    icon: "users",
    description: "Customer profiles, services taken & bookings",
    section: "daily",
  },
  {
    id: "services",
    label: "Services",
    href: "/dashboard/services",
    icon: "sparkles",
    description: "Service packages, prices & duration",
    section: "daily",
  },
  {
    id: "payments",
    label: "Payments",
    href: "/dashboard/payments",
    icon: "credit-card",
    description: "Cash, UPI & card collections and due balances",
    section: "daily",
  },
  {
    id: "reports",
    label: "Sales Reports",
    href: "/dashboard/reports",
    icon: "bar-chart-3",
    description: "Revenue summary & downloadable sales CSV",
    section: "daily",
  },
  {
    id: "marketing",
    label: "Promotions",
    href: "/dashboard/marketing",
    icon: "megaphone",
    description: "14-day WhatsApp offers for opted-in customers",
    section: "growth",
  },
  {
    id: "billing",
    label: "Plan & Wallet",
    href: "/dashboard/billing",
    icon: "wallet",
    description: "Nexora Pro plan & WhatsApp recharge balance",
    section: "growth",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/dashboard/settings",
    icon: "settings",
    description: "Shop details, account & weekly WhatsApp report",
    section: "growth",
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
