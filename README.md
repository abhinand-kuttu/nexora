# Nexora — Phase 1 Foundation

**Nexora** is a multi-tenant business operations SaaS platform built with Next.js (App Router), TypeScript, Tailwind CSS, and Supabase (Authentication + PostgreSQL with Row Level Security).

## Phase 1 Scope

- **Authentication**: Owner registration, login, logout, forgot password, reset password, PKCE/OTP `/auth/callback`, and Next.js 16 `proxy.ts` route protection.
- **Business Onboarding**: Collects Business Name, Owner Name, Email, Phone Number, extensible Business Category (`Car Wash` active for Phase 1), and Business Address via atomic `create_business_with_owner` RPC.
- **Multi-Tenant Database & RLS**:
  - `business_categories`
  - `profiles`
  - `businesses` (unique tenant UUID)
  - `business_members` (RBAC roles: `owner`, `admin`, `staff`)
  - `notification_preferences` (scoped per `business_id`, structured for future WhatsApp daily reports)
- **Dashboard Foundation**:
  - Responsive collapsible sidebar + mobile drawer (`Overview`, `Customers`, `Services`, `Bookings`, `Payments`, `Reports`, `Settings`)
  - Workspace switcher for multi-business owners
  - Overview summary cards (`Total Customers`, `Today's Revenue`, `Pending Payments`, `Today's Bookings`) with clearly labeled Phase 1 **Demo Data**
  - Prepared Phase 2 module pages (`Customers`, `Services`, `Bookings`, `Payments`, `Reports`)
- **Settings**:
  - **Business Profile** (`/dashboard/settings`)
  - **Account Details** (`/dashboard/settings/account`)
  - **Notification Preferences** (`/dashboard/settings/notifications`, including future WhatsApp daily report configuration structure)

---

## Setup Guide

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and set your Supabase credentials:

```bash
cp .env.example .env.local
```

Required variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL` (defaults to `http://localhost:3000`)

> **Security:** Never expose `SUPABASE_SERVICE_ROLE_KEY` in client code or `NEXT_PUBLIC_*` environment variables.

### 3. Apply Supabase SQL Migration

Run the Phase 1 foundation migration in your Supabase SQL Editor or via Supabase CLI:

- Migration file: `supabase/migrations/20261216180000_phase1_foundation.sql`

### 4. Configure Supabase Auth Redirect URLs

In **Supabase Dashboard → Authentication → URL Configuration**, add:
- Site URL: `http://localhost:3000`
- Redirect URLs: `http://localhost:3000/auth/callback`

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Verification & Testing

```bash
npm run lint
npm run build
npm test
```

See `tests/` for unit, route-protection, validation, and optional live Supabase RLS/auth integration tests (run when `.env.local` and `SUPABASE_SERVICE_ROLE_KEY` are provided).
