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
    id: "whatsapp",
    label: "WhatsApp & SMS",
    href: "/dashboard/settings/whatsapp",
    icon: "message-square",
    description: "Choose WhatsApp or SMS for customer pickup alerts",
    section: "growth",
  },
  {
    id: "billing",
    label: "Subscription",
    href: "/dashboard/billing",
    icon: "wallet",
    description: "Nexora Pro plan & setup payment",
    section: "growth",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/dashboard/settings",
    icon: "settings",
    description: "Shop details, account & customer pickup alerts",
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
    label: "WhatsApp & SMS",
    href: "/dashboard/settings/whatsapp",
    description: "Choose WhatsApp or SMS for customer wash-ready alerts",
  },
] as const;
