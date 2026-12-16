import type { DemoActivityItem, DemoMetricCard } from "@/types/nexora";

/**
 * PHASE 1 DEMO DATA
 * Clearly marked preview metrics for the Car Wash demo vertical until
 * Phase 2 operational tables (customers, services, bookings, payments) are wired.
 */
export const OVERVIEW_DEMO_METRICS: DemoMetricCard[] = [
  {
    id: "total-customers",
    label: "Total Customers",
    value: "148",
    delta: "+12.4%",
    deltaType: "positive",
    subtitle: "42 active repeat pass members (Demo)",
    icon: "users",
  },
  {
    id: "todays-revenue",
    label: "Today's Revenue",
    value: "$1,285.00",
    delta: "+18.2%",
    deltaType: "positive",
    subtitle: "Across 19 settled wash tickets (Demo)",
    icon: "dollar-sign",
  },
  {
    id: "pending-payments",
    label: "Pending Payments",
    value: "$340.00",
    delta: "4 open",
    deltaType: "warning",
    subtitle: "2 fleet invoices & 2 counter tabs (Demo)",
    icon: "clock-alert",
  },
  {
    id: "todays-bookings",
    label: "Today's Bookings",
    value: "23",
    delta: "6 active bays",
    deltaType: "neutral",
    subtitle: "6 in wash · 11 upcoming · 6 done (Demo)",
    icon: "calendar-check",
  },
];

export const DEMO_WASH_QUEUE: DemoActivityItem[] = [
  {
    id: "DEMO-1042",
    customer: "Marcus Vance",
    vehicle: "2024 Porsche Macan · Black",
    service: "Signature Ceramic Foam & Interior",
    bay: "Bay 01",
    time: "17:45",
    amount: "$115.00",
    status: "in_progress",
  },
  {
    id: "DEMO-1041",
    customer: "Apex Logistics Fleet",
    vehicle: "3x Ford Transit Vans",
    service: "Commercial Fleet Exterior Wash",
    bay: "Bay 03",
    time: "17:10",
    amount: "$195.00",
    status: "pending_payment",
  },
  {
    id: "DEMO-1040",
    customer: "Elena Rostova",
    vehicle: "2023 Tesla Model Y · Pearl",
    service: "Express Touchless + Wax Sealant",
    bay: "Bay 02",
    time: "16:30",
    amount: "$58.00",
    status: "completed",
  },
  {
    id: "DEMO-1039",
    customer: "Devon Brooks",
    vehicle: "2022 BMW M340i · Tanzanite",
    service: "Deep Wheel & Undercarriage Rinse",
    bay: "Bay 01",
    time: "18:30",
    amount: "$85.00",
    status: "scheduled",
  },
];

export interface ModuleRoadmapSpec {
  slug: string;
  title: string;
  subtitle: string;
  phaseBadge: string;
  plannedEntities: string[];
  capabilities: { title: string; description: string }[];
}

export const PHASE2_MODULE_SPECS: Record<string, ModuleRoadmapSpec> = {
  customers: {
    slug: "customers",
    title: "Customer Directory",
    subtitle:
      "Multi-tenant customer CRM with vehicle registry, visit history, and fleet billing profiles.",
    phaseBadge: "Phase 2 Module",
    plannedEntities: ["customers", "customer_vehicles", "membership_passes"],
    capabilities: [
      {
        title: "Vehicle & Plate Lookup",
        description: "Track multiple vehicles per owner with license plate, color, and paint notes.",
      },
      {
        title: "Tenant-Isolated History",
        description: "Every customer record strictly scoped to your active business_id via RLS.",
      },
      {
        title: "Loyalty & Fleet Accounts",
        description: "Support monthly unlimited wash plans and corporate fleet invoicing.",
      },
    ],
  },
  services: {
    slug: "services",
    title: "Service Catalog",
    subtitle:
      "Configurable wash tiers, detailing add-ons, bay durations, and category-driven pricing.",
    phaseBadge: "Phase 2 Module",
    plannedEntities: ["services", "service_addons", "pricing_tiers"],
    capabilities: [
      {
        title: "Wash Tiers & Add-Ons",
        description: "Define Express, Deluxe, Ceramic, and Interior packages with duration estimates.",
      },
      {
        title: "Vehicle Size Pricing",
        description: "Adjust rates automatically across Sedan, SUV, Truck, and Fleet classes.",
      },
      {
        title: "Category Extensibility",
        description: "Catalog adapts seamlessly as Nexora enables new service categories beyond Car Wash.",
      },
    ],
  },
  bookings: {
    slug: "bookings",
    title: "Bookings & Bay Queue",
    subtitle:
      "Real-time appointment calendar, walk-in queue, and bay capacity scheduling.",
    phaseBadge: "Phase 2 Module",
    plannedEntities: ["bookings", "service_bays", "booking_status_logs"],
    capabilities: [
      {
        title: "Live Bay Dispatch",
        description: "Assign incoming vehicles to Wash Bays 1–4 with live timer status.",
      },
      {
        title: "Walk-In & Online Slots",
        description: "Prevent double-booking with automated slot capacity and buffer enforcement.",
      },
      {
        title: "Automated Notifications",
        description: "Trigger booking and pickup-ready alerts aligned with your notification settings.",
      },
    ],
  },
  payments: {
    slug: "payments",
    title: "Payments & Invoices",
    subtitle:
      "Point-of-sale checkout, pending tab tracking, split tenders, and tax-ready receipts.",
    phaseBadge: "Phase 2 Module",
    plannedEntities: ["invoices", "payments", "payment_reconciliations"],
    capabilities: [
      {
        title: "Pending Balance Tracking",
        description: "Monitor unsettled counter tabs and corporate fleet net-15 invoices.",
      },
      {
        title: "Multi-Method Ledger",
        description: "Record card, cash, transfer, and membership redemptions per business ID.",
      },
      {
        title: "Daily Closeout",
        description: "Reconcile end-of-shift totals ready for automated daily owner summaries.",
      },
    ],
  },
  reports: {
    slug: "reports",
    title: "Reports & Analytics",
    subtitle:
      "Executive revenue metrics, service mix breakdowns, and scheduled WhatsApp daily digest delivery.",
    phaseBadge: "Phase 2 Module",
    plannedEntities: ["daily_snapshots", "report_deliveries", "whatsapp_dispatch_logs"],
    capabilities: [
      {
        title: "Revenue & Throughput Trends",
        description: "Compare daily, weekly, and monthly wash volume and average ticket value.",
      },
      {
        title: "WhatsApp Daily Owner Digest",
        description: "Uses your Notification Preferences schedule to send automated evening summaries.",
      },
      {
        title: "CSV & Accounting Export",
        description: "Export tenant-scoped financial ledgers for bookkeeping and tax prep.",
      },
    ],
  },
};
