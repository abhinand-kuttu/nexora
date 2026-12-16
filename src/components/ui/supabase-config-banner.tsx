import { getSupabaseConfigStatus } from "@/lib/supabase/env";
import { Alert } from "./alert";

export function SupabaseConfigBanner() {
  const status = getSupabaseConfigStatus();
  if (status.configured) {
    return null;
  }

  return (
    <Alert variant="warning" title="Supabase Configuration Required">
      <p>{status.reason}</p>
      <p className="mt-1.5 text-amber-200/80">
        Copy <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">.env.example</code>{" "}
        to <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">.env.local</code>, add
        your Supabase URL &amp; anon key, and run{" "}
        <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">
          supabase/migrations/20261216180000_phase1_foundation.sql
        </code>
        .
      </p>
    </Alert>
  );
}
