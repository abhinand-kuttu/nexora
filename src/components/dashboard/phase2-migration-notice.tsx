import { Alert } from "@/components/ui/alert";

export function Phase2MigrationNotice() {
  return (
    <Alert variant="warning" title="Phase 2 Database Migration Required">
      <p>
        The Phase 2 tables (
        <code className="rounded bg-amber-900/10 dark:bg-black/30 px-1 py-0.5 font-mono">customers</code>,{" "}
        <code className="rounded bg-amber-900/10 dark:bg-black/30 px-1 py-0.5 font-mono">services</code>,{" "}
        <code className="rounded bg-amber-900/10 dark:bg-black/30 px-1 py-0.5 font-mono">bookings</code>,{" "}
        <code className="rounded bg-amber-900/10 dark:bg-black/30 px-1 py-0.5 font-mono">payments</code>) are not yet
        present in your Supabase schema cache.
      </p>
      <p className="mt-1.5 text-amber-800 dark:text-amber-200/85">
        Run{" "}
        <code className="rounded bg-amber-900/10 dark:bg-black/30 px-1.5 py-0.5 font-mono">
          supabase/migrations/20261216203000_phase2_core_modules.sql
        </code>{" "}
        in your Supabase SQL Editor and reload this page.
      </p>
    </Alert>
  );
}
