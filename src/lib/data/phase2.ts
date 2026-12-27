import "server-only";

import { io } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { calculateDashboardAnalytics, roundMoney } from "@/lib/analytics";
import { getTodayIsoInTimezone } from "@/lib/format";
import type {
  BookingRow,
  CustomerRow,
  PaymentRow,
  ServiceRow,
} from "@/types/database";
import type {
  BookingWithDetails,
  CustomerWithStats,
  DashboardAnalytics,
  PaymentWithDetails,
} from "@/types/nexora";

function isMissingPhase2TableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

export async function getBusinessCustomers(businessId: string): Promise<{
  customers: CustomerWithStats[];
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data: customerRows, error } = await supabase
    .from("customers")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingPhase2TableError(error)) {
      return { customers: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  const { data: bookingRows } = await supabase
    .from("bookings")
    .select("customer_id, booking_date, booking_time, status, amount_paid, service_name")
    .eq("business_id", businessId)
    .order("booking_date", { ascending: false })
    .order("booking_time", { ascending: false })
    .order("created_at", { ascending: false });

  const statsMap = new Map<
    string,
    {
      bookingCount: number;
      lastVisitDate: string | null;
      totalSpent: number;
      latestServiceName: string | null;
      servicesTaken: string[];
      seenServices: Set<string>;
    }
  >();

  for (const row of bookingRows ?? []) {
    const existing = statsMap.get(row.customer_id) ?? {
      bookingCount: 0,
      lastVisitDate: null,
      totalSpent: 0,
      latestServiceName: null,
      servicesTaken: [],
      seenServices: new Set<string>(),
    };
    existing.bookingCount += 1;
    if (!existing.lastVisitDate || row.booking_date > existing.lastVisitDate) {
      existing.lastVisitDate = row.booking_date;
    }
    if (row.status !== "cancelled") {
      existing.totalSpent = roundMoney(existing.totalSpent + (Number(row.amount_paid) || 0));
      const serviceName = (row.service_name ?? "").trim();
      if (serviceName) {
        if (!existing.latestServiceName) {
          existing.latestServiceName = serviceName;
        }
        if (!existing.seenServices.has(serviceName)) {
          existing.seenServices.add(serviceName);
          existing.servicesTaken.push(serviceName);
        }
      }
    }
    statsMap.set(row.customer_id, existing);
  }

  const customers: CustomerWithStats[] = (customerRows ?? []).map((c: CustomerRow) => {
    const stats = statsMap.get(c.id);
    return {
      ...c,
      bookingCount: stats?.bookingCount ?? 0,
      lastVisitDate: stats?.lastVisitDate ?? null,
      totalSpent: stats?.totalSpent ?? 0,
      latestServiceName: stats?.latestServiceName ?? null,
      servicesTaken: stats?.servicesTaken ?? [],
    };
  });

  return { customers, migrationPending: false };
}

export async function getCustomerProfileDetail(
  businessId: string,
  customerId: string
): Promise<{
  customer: CustomerRow | null;
  bookings: BookingWithDetails[];
  payments: PaymentWithDetails[];
  totalBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data: customer, error } = await supabase
    .from("customers")
    .select("*")
    .eq("business_id", businessId)
    .eq("id", customerId)
    .maybeSingle();

  if (error) {
    if (isMissingPhase2TableError(error)) {
      return {
        customer: null,
        bookings: [],
        payments: [],
        totalBilled: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        migrationPending: true,
      };
    }
    throw new Error(error.message);
  }

  if (!customer) {
    return {
      customer: null,
      bookings: [],
      payments: [],
      totalBilled: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      migrationPending: false,
    };
  }

  const [bookingsRes, servicesRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("*")
      .eq("business_id", businessId)
      .eq("customer_id", customerId)
      .order("booking_date", { ascending: false })
      .order("booking_time", { ascending: false }),
    supabase
      .from("services")
      .select("id, name, duration_minutes, is_active")
      .eq("business_id", businessId),
    supabase
      .from("payments")
      .select("*")
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false }),
  ]);

  if (bookingsRes.error) {
    throw new Error(bookingsRes.error.message);
  }
  if (paymentsRes.error) {
    throw new Error(paymentsRes.error.message);
  }

  const bookingRows = bookingsRes.data;
  const serviceRows = servicesRes.data;
  const paymentRows = paymentsRes.data;

  const serviceMap = new Map((serviceRows ?? []).map((s) => [s.id, s]));
  const customerBookingIds = new Set((bookingRows ?? []).map((b) => b.id));
  const paymentsByBooking = new Map<string, PaymentRow[]>();
  const customerPaymentRows: PaymentRow[] = [];

  for (const p of paymentRows ?? []) {
    if (!customerBookingIds.has(p.booking_id)) continue;
    customerPaymentRows.push(p);
    const arr = paymentsByBooking.get(p.booking_id) ?? [];
    arr.push(p);
    paymentsByBooking.set(p.booking_id, arr);
  }

  let totalBilled = 0;
  let totalPaid = 0;

  const bookings: BookingWithDetails[] = (bookingRows ?? []).map((b: BookingRow) => {
    if (b.status !== "cancelled") {
      totalBilled += Number(b.total_amount) || 0;
      totalPaid += Number(b.amount_paid) || 0;
    }
    return {
      ...b,
      customer: {
        id: customer.id,
        full_name: customer.full_name,
        phone: customer.phone,
        vehicle_number: customer.vehicle_number,
        vehicle_model: customer.vehicle_model,
      },
      service: serviceMap.get(b.service_id) ?? null,
      payments: paymentsByBooking.get(b.id) ?? [],
    };
  });

  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const payments: PaymentWithDetails[] = customerPaymentRows.map((p) => {
    const booking = bookingById.get(p.booking_id);
    return {
      ...p,
      booking: booking
        ? {
            id: booking.id,
            booking_date: booking.booking_date,
            booking_time: booking.booking_time,
            service_name: booking.service_name,
            total_amount: booking.total_amount,
            amount_paid: booking.amount_paid,
            payment_status: booking.payment_status,
            status: booking.status,
            customer: {
              id: customer.id,
              full_name: customer.full_name,
              phone: customer.phone,
              vehicle_number: customer.vehicle_number,
            },
          }
        : null,
    };
  });

  totalBilled = roundMoney(totalBilled);
  totalPaid = roundMoney(totalPaid);

  return {
    customer,
    bookings,
    payments,
    totalBilled,
    totalPaid,
    outstandingBalance: roundMoney(Math.max(0, totalBilled - totalPaid)),
    migrationPending: false,
  };
}

export async function getBusinessServices(businessId: string): Promise<{
  services: ServiceRow[];
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("services")
    .select("*")
    .eq("business_id", businessId)
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  if (error) {
    if (isMissingPhase2TableError(error)) {
      return { services: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  return { services: data ?? [], migrationPending: false };
}

export async function getBusinessBookings(businessId: string): Promise<{
  bookings: BookingWithDetails[];
  customers: CustomerRow[];
  services: ServiceRow[];
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const [bookingsRes, customersRes, servicesRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("*")
      .eq("business_id", businessId)
      .order("booking_date", { ascending: false })
      .order("booking_time", { ascending: false }),
    supabase
      .from("customers")
      .select("*")
      .eq("business_id", businessId)
      .order("full_name", { ascending: true }),
    supabase
      .from("services")
      .select("*")
      .eq("business_id", businessId)
      .order("name", { ascending: true }),
    supabase
      .from("payments")
      .select("*")
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false }),
  ]);

  if (
    isMissingPhase2TableError(bookingsRes.error) ||
    isMissingPhase2TableError(customersRes.error) ||
    isMissingPhase2TableError(servicesRes.error) ||
    isMissingPhase2TableError(paymentsRes.error)
  ) {
    return {
      bookings: [],
      customers: [],
      services: [],
      migrationPending: true,
    };
  }

  if (bookingsRes.error) throw new Error(bookingsRes.error.message);

  const customers = customersRes.data ?? [];
  const services = servicesRes.data ?? [];
  const payments = paymentsRes.data ?? [];

  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const serviceMap = new Map(services.map((s) => [s.id, s]));
  const paymentsByBooking = new Map<string, PaymentRow[]>();
  for (const p of payments) {
    const arr = paymentsByBooking.get(p.booking_id) ?? [];
    arr.push(p);
    paymentsByBooking.set(p.booking_id, arr);
  }

  const bookings: BookingWithDetails[] = (bookingsRes.data ?? []).map((b) => {
    const cust = customerMap.get(b.customer_id);
    const svc = serviceMap.get(b.service_id);
    return {
      ...b,
      customer: cust
        ? {
            id: cust.id,
            full_name: cust.full_name,
            phone: cust.phone,
            vehicle_number: cust.vehicle_number,
            vehicle_model: cust.vehicle_model,
          }
        : null,
      service: svc
        ? {
            id: svc.id,
            name: svc.name,
            duration_minutes: svc.duration_minutes,
            is_active: svc.is_active,
          }
        : null,
      payments: paymentsByBooking.get(b.id) ?? [],
    };
  });

  return { bookings, customers, services, migrationPending: false };
}

export async function getBusinessPayments(businessId: string): Promise<{
  payments: PaymentWithDetails[];
  bookings: BookingWithDetails[];
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const [paymentsRes, bookingsBundle] = await Promise.all([
    supabase
      .from("payments")
      .select("*")
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false }),
    getBusinessBookings(businessId),
  ]);

  if (isMissingPhase2TableError(paymentsRes.error) || bookingsBundle.migrationPending) {
    return { payments: [], bookings: [], migrationPending: true };
  }
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);

  const bookingMap = new Map(bookingsBundle.bookings.map((b) => [b.id, b]));

  const payments: PaymentWithDetails[] = (paymentsRes.data ?? []).map((p) => {
    const booking = bookingMap.get(p.booking_id);
    return {
      ...p,
      booking: booking
        ? {
            id: booking.id,
            booking_date: booking.booking_date,
            booking_time: booking.booking_time,
            service_name: booking.service_name,
            total_amount: booking.total_amount,
            amount_paid: booking.amount_paid,
            payment_status: booking.payment_status,
            status: booking.status,
            customer: booking.customer
              ? {
                  id: booking.customer.id,
                  full_name: booking.customer.full_name,
                  phone: booking.customer.phone,
                  vehicle_number: booking.customer.vehicle_number,
                }
              : null,
          }
        : null,
    };
  });

  return {
    payments,
    bookings: bookingsBundle.bookings,
    migrationPending: false,
  };
}

export async function getBusinessDashboardAnalytics({
  businessId,
  timezone,
  currency,
}: {
  businessId: string;
  timezone: string;
  currency: string;
}): Promise<{
  analytics: DashboardAnalytics;
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();
  const todayIso = getTodayIsoInTimezone(timezone);

  const [customersRes, bookingsRes, paymentsRes] = await Promise.all([
    supabase.from("customers").select("id, full_name").eq("business_id", businessId),
    supabase
      .from("bookings")
      .select(
        "id, customer_id, service_name, total_amount, amount_paid, payment_status, booking_date, booking_time, status, created_at"
      )
      .eq("business_id", businessId)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select("id, booking_id, amount, payment_method, payment_date, created_at")
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false }),
  ]);

  if (
    isMissingPhase2TableError(customersRes.error) ||
    isMissingPhase2TableError(bookingsRes.error) ||
    isMissingPhase2TableError(paymentsRes.error)
  ) {
    return {
      analytics: calculateDashboardAnalytics({
        todayIso,
        timezone,
        currency,
        totalCustomers: 0,
        bookings: [],
        payments: [],
      }),
      migrationPending: true,
    };
  }

  const customers = customersRes.data ?? [];
  const bookings = bookingsRes.data ?? [];
  const payments = paymentsRes.data ?? [];

  const customerNameMap = new Map(customers.map((c) => [c.id, c.full_name]));
  const bookingInfoMap = new Map(
    bookings.map((b) => [
      b.id,
      {
        customerName: customerNameMap.get(b.customer_id),
        serviceName: b.service_name,
      },
    ])
  );

  const analytics = calculateDashboardAnalytics({
    todayIso,
    timezone,
    currency,
    totalCustomers: customers.length,
    bookings: bookings.map((b) => ({
      ...b,
      customerName: customerNameMap.get(b.customer_id),
    })),
    payments: payments.map((p) => ({
      ...p,
      customerName: bookingInfoMap.get(p.booking_id)?.customerName,
      serviceName: bookingInfoMap.get(p.booking_id)?.serviceName,
    })),
  });

  return { analytics, migrationPending: false };
}
