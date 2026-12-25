import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <header className="border-b border-slate-200/80 bg-white/85 dark:border-slate-800/80 dark:bg-[#080D1B]/85 px-6 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between">
          <NexoraLogo />
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="nexora-panel max-w-md w-full rounded-2xl p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-blue-600 dark:border-slate-700/80 dark:bg-[#141D34] dark:text-blue-400">
            <Compass className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
              404 · NOT FOUND
            </p>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
              Page not found
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              The Nexora route you requested does not exist or has moved.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 text-sm font-medium text-white hover:from-blue-500 hover:to-indigo-500 shadow-md shadow-blue-600/20"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to Nexora
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
