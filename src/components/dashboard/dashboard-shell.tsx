"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  LifeBuoy,
  LogOut,
  Menu,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { signOutAction } from "@/lib/actions/auth";
import { DASHBOARD_NAV_ITEMS } from "@/lib/constants/navigation";
import type { WorkspaceContext } from "@/types/nexora";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BusinessSwitcher } from "./business-switcher";
import { NavIcon } from "./nav-icon";

const ADMIN_NAV_ITEMS = [
  {
    id: "admin-overview",
    label: "Admin Overview",
    href: "/dashboard/admin/businesses",
    description: "Cross-tenant businesses, customers & operations overview",
    icon: Building2,
  },
  {
    id: "admin-subscriptions",
    label: "Admin Subscriptions",
    href: "/dashboard/admin/subscriptions",
    description: "Tenant plans, renewals & subscription controls",
    icon: SlidersHorizontal,
  },
  {
    id: "admin-billing",
    label: "Admin Billing",
    href: "/dashboard/admin/billing",
    description: "Platform WhatsApp billing, wallet & pricing oversight",
    icon: ShieldAlert,
  },
  {
    id: "admin-support",
    label: "Admin Support",
    href: "/dashboard/admin/support",
    description: "Customer support inbox & ticket triage",
    icon: LifeBuoy,
  },
] as const;

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function isWhatsAppSettingsRoute(pathname: string): boolean {
  return (
    pathname === "/dashboard/settings/whatsapp" ||
    pathname.startsWith("/dashboard/settings/whatsapp/")
  );
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  if (href === "/dashboard/settings" && isWhatsAppSettingsRoute(pathname)) {
    return false;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getPageHeaderMeta(pathname: string): { title: string; subtitle: string } {
  const matchedAdmin = ADMIN_NAV_ITEMS.find((item) =>
    isRouteActive(pathname, item.href)
  );
  if (matchedAdmin) {
    return { title: matchedAdmin.label, subtitle: matchedAdmin.description };
  }
  const matched = DASHBOARD_NAV_ITEMS.find((item) =>
    isRouteActive(pathname, item.href)
  );
  if (matched) {
    return { title: matched.label, subtitle: matched.description };
  }
  return {
    title: "Dashboard",
    subtitle: "Multi-tenant business workspace",
  };
}

export function DashboardShell({
  workspace,
  isPlatformAdmin = false,
  children,
}: {
  workspace: WorkspaceContext;
  isPlatformAdmin?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const displayName =
    workspace.profile.full_name.trim() || workspace.activeBusiness.owner_name;
  const initials = getInitials(displayName, workspace.user.email);
  const pageMeta = getPageHeaderMeta(pathname);

  const dailyNavItems = DASHBOARD_NAV_ITEMS.filter(
    (item) => item.section !== "growth"
  );
  const growthNavItems = DASHBOARD_NAV_ITEMS.filter(
    (item) => item.section === "growth"
  );

  const renderNavLink = (
    item: (typeof DASHBOARD_NAV_ITEMS)[number],
    collapsed: boolean,
    onNavigate?: () => void
  ) => {
    const active = isRouteActive(pathname, item.href);
    return (
      <Link
        key={item.id}
        href={item.href}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        className={`group flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
          active
            ? "bg-gradient-to-r from-blue-50 to-indigo-50/70 text-blue-700 border border-blue-200 shadow-xs dark:from-blue-600/20 dark:to-indigo-600/10 dark:text-white dark:border-blue-500/30 dark:shadow-sm"
            : "text-slate-600 border border-transparent hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
        }`}
      >
        <span className="flex min-w-0 items-center gap-3">
          <NavIcon
            name={item.icon}
            className={`h-4 w-4 shrink-0 transition-colors ${
              active
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
            }`}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && item.badge && (
          <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-400">
            {item.badge}
          </span>
        )}
      </Link>
    );
  };

  const renderSidebarLinks = (collapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Sidebar">
      <div className="space-y-1">
        {!collapsed && (
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
            Daily Desk
          </p>
        )}
        {dailyNavItems.map((item) => renderNavLink(item, collapsed, onNavigate))}
      </div>

      {growthNavItems.length > 0 && (
        <div className="pt-3 mt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
              Growth &amp; Settings
            </p>
          )}
          {growthNavItems.map((item) => renderNavLink(item, collapsed, onNavigate))}
        </div>
      )}

      {isPlatformAdmin && (
        <div className="pt-3 mt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
              Admin Console
            </p>
          )}
          {ADMIN_NAV_ITEMS.map((item) => {
            const active = isRouteActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                  active
                    ? "bg-gradient-to-r from-indigo-50 to-blue-50/70 text-indigo-700 border border-indigo-200 shadow-xs dark:from-indigo-600/20 dark:to-blue-600/10 dark:text-white dark:border-indigo-500/30 dark:shadow-sm"
                    : "text-slate-600 border border-transparent hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[var(--background)] text-[var(--foreground)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200/90 bg-white dark:border-slate-800/80 dark:bg-[#0A101E] transition-all duration-200 sticky top-0 h-screen ${
          isCollapsed ? "w-[78px]" : "w-64"
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-slate-200/80 dark:border-slate-800/80 px-4 ${
            isCollapsed ? "justify-center" : "justify-between"
          }`}
        >
          <NexoraLogo href="/dashboard" compact={isCollapsed} />
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {isCollapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              aria-label="Expand sidebar"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="p-3">
          <BusinessSwitcher
            activeBusiness={workspace.activeBusiness}
            memberships={workspace.memberships}
            collapsed={isCollapsed}
          />
        </div>

        {renderSidebarLinks(isCollapsed)}

        <div className="border-t border-slate-200/80 dark:border-slate-800/80 p-3">
          <div
            className={`flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200/80 dark:bg-[#0F172A]/80 dark:border-slate-800/80 p-2.5 ${
              isCollapsed ? "justify-center" : "justify-between"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500/15 to-indigo-500/15 border border-blue-300/60 text-xs font-semibold text-blue-700 dark:from-blue-500/30 dark:to-indigo-500/30 dark:border-blue-400/25 dark:text-blue-200">
                {initials}
              </div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                    {workspace.activeRole}
                  </p>
                </div>
              )}
            </div>
            {!isCollapsed && (
              <form action={signOutAction}>
                <button
                  type="submit"
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0A101E] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-4">
              <NexoraLogo href="/dashboard" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-3">
              <BusinessSwitcher
                activeBusiness={workspace.activeBusiness}
                memberships={workspace.memberships}
              />
            </div>
            {renderSidebarLinks(false, () => setMobileOpen(false))}
            <div className="border-t border-slate-200/80 dark:border-slate-800/80 p-3">
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-200 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 dark:border-slate-800/80 dark:bg-[#070B16]/85 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-white lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                {pageMeta.title}
              </h1>
              <p className="hidden sm:block truncate text-xs text-slate-500 dark:text-slate-400">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant="brand" className="hidden md:inline-flex">
              <ShieldCheck className="h-3 w-3" />
              {workspace.activeBusiness.category?.name ?? "Business"}
            </Badge>

            <ThemeToggle />

            <Link
              href="/dashboard/settings/account"
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:border-slate-600 transition-colors"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                {initials}
              </span>
              <span className="hidden md:inline max-w-[130px] truncate">
                {displayName}
              </span>
            </Link>

            <form action={signOutAction} className="hidden sm:block lg:hidden">
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 dark:border-slate-800 dark:bg-[#0E1528] dark:text-slate-400 dark:hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 nexora-grid-bg">
          <div className="mx-auto max-w-7xl animate-fade-up">{children}</div>
        </main>
      </div>
    </div>
  );
}
