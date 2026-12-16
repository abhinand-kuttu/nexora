"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { signOutAction } from "@/lib/actions/auth";
import { DASHBOARD_NAV_ITEMS } from "@/lib/constants/navigation";
import type { WorkspaceContext } from "@/types/nexora";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { BusinessSwitcher } from "./business-switcher";
import { NavIcon } from "./nav-icon";

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getPageHeaderMeta(pathname: string): { title: string; subtitle: string } {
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
  children,
}: {
  workspace: WorkspaceContext;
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

  const renderSidebarLinks = (collapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Sidebar">
      {DASHBOARD_NAV_ITEMS.map((item) => {
        const active = isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.id}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={`group flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
              active
                ? "bg-gradient-to-r from-blue-600/20 to-indigo-600/10 text-white border border-blue-500/30 shadow-sm"
                : "text-slate-400 border border-transparent hover:bg-slate-800/60 hover:text-slate-100"
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <NavIcon
                name={item.icon}
                className={`h-4 w-4 shrink-0 transition-colors ${
                  active
                    ? "text-blue-400"
                    : "text-slate-400 group-hover:text-slate-200"
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </span>
            {!collapsed && item.badge && (
              <span className="rounded-md border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#060913] text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-800/80 bg-[#0A101E] transition-all duration-200 sticky top-0 h-screen ${
          isCollapsed ? "w-[78px]" : "w-64"
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-slate-800/80 px-4 ${
            isCollapsed ? "justify-center" : "justify-between"
          }`}
        >
          <NexoraLogo href="/dashboard" compact={isCollapsed} />
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200 transition-colors cursor-pointer"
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
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200 transition-colors cursor-pointer"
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

        <div className="border-t border-slate-800/80 p-3">
          <div
            className={`flex items-center gap-3 rounded-xl bg-[#0F172A]/80 p-2.5 border border-slate-800/80 ${
              isCollapsed ? "justify-center" : "justify-between"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500/30 to-indigo-500/30 border border-blue-400/25 text-xs font-semibold text-blue-200">
                {initials}
              </div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-100">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] text-slate-400 capitalize">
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
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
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
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-slate-800 bg-[#0A101E] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
              <NexoraLogo href="/dashboard" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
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
            <div className="border-t border-slate-800/80 p-3">
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-[#121A2D] px-3 py-2.5 text-xs font-medium text-slate-200 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 transition-colors"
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#070B16]/85 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] text-slate-300 hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-white">
                {pageMeta.title}
              </h1>
              <p className="hidden sm:block truncate text-xs text-slate-400">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Badge variant="brand" className="hidden md:inline-flex">
              <ShieldCheck className="h-3 w-3" />
              {workspace.activeBusiness.category?.name ?? "Business"}
            </Badge>

            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-800/90 bg-[#0E1528] px-3 py-1.5 text-xs">
              <span className="text-slate-400">Tenant</span>
              <span className="font-mono text-[11px] text-slate-200">
                {workspace.activeBusiness.id.slice(0, 8)}
              </span>
            </div>

            <Link
              href="/dashboard/settings/account"
              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0E1528] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-500/20 text-[11px] font-semibold text-blue-300">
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
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-[#0E1528] text-slate-400 hover:text-rose-300"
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
