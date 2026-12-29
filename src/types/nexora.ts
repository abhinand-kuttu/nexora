import type {
  BookingRow,
  BookingStatus,
  BusinessCategoryRow,
  BusinessMemberRole,
  BusinessMemberRow,
  BusinessRow,
  BusinessSubscriptionRow,
  BusinessSubscriptionStatus,
  CustomerNotificationChannel,
  CustomerRow,
  MarketingCampaignRow,
  MarketingMessageLogRow,
  NotificationPreferencesRow,
  PaymentMethod,
  PaymentRow,
  ProfileRow,
  RazorpayPaymentRow,
  ServiceRow,
  SubscriptionSetupFeeStatus,
  SupportRequestRow,
  WhatsAppBillingWalletRow,
  WhatsAppConnectionMethod,
  WhatsAppConnectionStatus,
  WhatsAppPricingCategory,
  WhatsAppPricingConfigRow,
  WhatsAppProviderInvoiceRow,
  WhatsAppProviderUsageEventRow,
  WhatsAppRechargeOrderRow,
  WhatsAppWalletLedgerRow,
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
  | "megaphone"
  | "message-square"
  | "wallet"
  | "settings";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: SidebarIconName;
  badge?: string;
  description: string;
  section?: "daily" | "growth";
}

export interface CustomerWithStats extends CustomerRow {
  bookingCount: number;
  lastVisitDate: string | null;
  totalSpent: number;
  latestServiceName: string | null;
  servicesTaken: string[];
}

export interface BookingWithDetails extends BookingRow {
  customer: Pick<
    CustomerRow,
    "id" | "full_name" | "phone" | "vehicle_number" | "vehicle_model"
  > | null;
  service: Pick<ServiceRow, "id" | "name" | "duration_minutes" | "is_active"> | null;
  payments: PaymentRow[];
}

export interface PaymentWithDetails extends PaymentRow {
  booking: {
    id: string;
    booking_date: string;
    booking_time: string;
    service_name: string;
    total_amount: number;
    amount_paid: number;
    payment_status: BookingRow["payment_status"];
    status: BookingStatus;
    customer: Pick<CustomerRow, "id" | "full_name" | "phone" | "vehicle_number"> | null;
  } | null;
}

export interface RecentActivityEntry {
  id: string;
  type: "booking" | "payment";
  title: string;
  subtitle: string;
  amount: number;
  timestamp: string;
  statusLabel: string;
  tone: "brand" | "success" | "warning" | "danger" | "default";
  href: string;
}

export interface DashboardAnalytics {
  todayIso: string;
  totalCustomers: number;
  todaysBookingsCount: number;
  todaysBookingsBreakdown: Record<BookingStatus, number>;
  todaysRevenueRecorded: number;
  todaysMoneyCollected: number;
  outstandingBalanceTotal: number;
  outstandingBookingsCount: number;
  totalRevenueRecordedAllTime: number;
  totalMoneyCollectedAllTime: number;
  paymentMethodBreakdown: Record<PaymentMethod, number>;
  topServices: {
    serviceName: string;
    bookingCount: number;
    revenueRecorded: number;
  }[];
  recentActivity: RecentActivityEntry[];
}

export interface DailyWhatsAppReportData {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate: string;
  periodStart?: string;
  frequency?: "weekly" | "daily";
  totalBookings: number;
  completedBookings: number;
  newCustomers: number;
  totalRevenueCollected: number;
  totalOutstandingPayments: number;
  transactionCount: number;
  paymentMethodBreakdown: Record<PaymentMethod, number>;
}

export interface WhatsAppConnectionTestData {
  configured: boolean;
  paused?: boolean;
  wabaId?: string;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  templateName?: string;
}

export interface WhatsAppDiscoveredPhoneNumber {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string | null;
  qualityRating: string | null;
}

export interface WhatsAppDiscoveredWaba {
  wabaId: string;
  wabaName: string;
  metaBusinessId?: string | null;
  metaBusinessName?: string | null;
  phoneNumbers: WhatsAppDiscoveredPhoneNumber[];
}

export interface WhatsAppConnectionSummary {
  businessId: string;
  status: WhatsAppConnectionStatus;
  connectionMethod: WhatsAppConnectionMethod | null;
  metaBusinessId: string | null;
  metaBusinessName: string | null;
  wabaId: string | null;
  wabaName: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  templateName: string;
  templateLanguage: string;
  availableAccounts: WhatsAppDiscoveredWaba[];
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  disconnectedAt: string | null;
  lastError: string | null;
  hasStoredToken: boolean;
  integrationPaused: boolean;
  oauthConfigured: boolean;
  embeddedSignupConfigured: boolean;
}

export interface MarketingCustomerSummary {
  id: string;
  full_name: string;
  phone: string;
  is_active: boolean;
  marketing_opt_in: boolean;
  marketing_opt_in_at: string | null;
  marketing_unsubscribed_at: string | null;
}

export interface MarketingMetricsSummary {
  eligibleCount: number;
  unsubscribedCount: number;
  sentCount: number;
  deliveredCount: number;
  failedCount: number;
}

export interface MarketingLogWithDetails extends MarketingMessageLogRow {
  customerName: string | null;
  customerPhone: string | null;
  campaignTitle: string | null;
}

export interface MarketingDashboardData {
  campaigns: MarketingCampaignRow[];
  logs: MarketingLogWithDetails[];
  customers: MarketingCustomerSummary[];
  connection: WhatsAppConnectionSummary;
  summary: MarketingMetricsSummary;
  notificationChannel: CustomerNotificationChannel;
  migrationPending: boolean;
  integrationPaused: boolean;
}

export interface PostWashNotificationPayload {
  bookingId: string;
  channel: CustomerNotificationChannel;
  enabled: boolean;
  customerName: string;
  recipientPhone: string | null;
  message: string;
  quickActionUrl: string | null;
  apiStatus: "sent" | "skipped" | "failed" | "disabled";
  apiDetail: string;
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

export interface BillingPlatformStatus {
  whatsappBillingLiveEnabled: boolean;
  paymentGatewayLiveEnabled: boolean;
  razorpayConfigured: boolean;
  missingRazorpayVars: string[];
  razorpayMode: "test" | "live";
  razorpayCheckoutAllowed: boolean;
  razorpayPlanConfigured: boolean;
  showClientWhatsAppWallet?: boolean;
}

export interface PlatformAdminAccessStatus {
  isAuthorized: boolean;
  emailAuthorized: boolean;
  dbAdminRowPresent: boolean;
  migrationPending: boolean;
  normalizedEmail: string;
}

export interface UsagePriceBreakdown {
  providerCostPaise: number;
  serviceMarginPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  finalChargePaise: number;
}

export interface EstimatedCategoryUsage {
  count: number;
  unitChargePaise: number;
  estimatedChargePaise: number;
}

export interface EstimatedPendingUsageSummary {
  totalEstimatedPaise: number;
  totalUnbilledMessages: number;
  byCategory: Record<WhatsAppPricingCategory, EstimatedCategoryUsage>;
}

export interface BusinessBillingDashboardData {
  businessId: string;
  subscription: BusinessSubscriptionRow | null;
  wallet: WhatsAppBillingWalletRow | null;
  pricingConfigs: WhatsAppPricingConfigRow[];
  rechargeOrders: WhatsAppRechargeOrderRow[];
  razorpayPayments: RazorpayPaymentRow[];
  ledgerEntries: WhatsAppWalletLedgerRow[];
  usageEvents: WhatsAppProviderUsageEventRow[];
  estimatedPendingUsage: EstimatedPendingUsageSummary;
  estimatedRemainingBalancePaise: number;
  platformStatus: BillingPlatformStatus;
  migrationPending: boolean;
}

export interface PlatformBillingBusinessSummary {
  id: string;
  name: string;
  email: string;
  currency: string;
}

export interface PlatformBillingAdminData {
  authorized: boolean;
  access: PlatformAdminAccessStatus;
  platformStatus: BillingPlatformStatus;
  migrationPending: boolean;
  businesses: PlatformBillingBusinessSummary[];
  subscriptions: BusinessSubscriptionRow[];
  wallets: WhatsAppBillingWalletRow[];
  pricingConfigs: WhatsAppPricingConfigRow[];
  rechargeOrders: WhatsAppRechargeOrderRow[];
  razorpayPayments: RazorpayPaymentRow[];
  ledgerEntries: WhatsAppWalletLedgerRow[];
  usageEvents: WhatsAppProviderUsageEventRow[];
  providerInvoices: WhatsAppProviderInvoiceRow[];
}

export interface AdminBusinessDirectoryEntry {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  categoryName: string;
  timezone: string;
  currency: string;
  createdAt: string;
  customerCount: number;
  bookingCount: number;
  subscriptionStatus: BusinessSubscriptionStatus | null;
  setupFeeStatus: SubscriptionSetupFeeStatus | null;
  walletBalancePaise: number;
}

export interface AdminCustomerDirectoryEntry {
  id: string;
  businessId: string;
  businessName: string;
  fullName: string;
  phone: string;
  email: string | null;
  vehicleNumber: string;
  marketingOptIn: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface AdminOperationsConsoleData {
  authorized: boolean;
  access: PlatformAdminAccessStatus;
  migrationPending: boolean;
  businesses: AdminBusinessDirectoryEntry[];
  customers: AdminCustomerDirectoryEntry[];
  supportRequests: SupportRequestRow[];
  subscriptions: BusinessSubscriptionRow[];
  wallets: WhatsAppBillingWalletRow[];
}
