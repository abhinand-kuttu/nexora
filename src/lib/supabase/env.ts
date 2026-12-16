export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

const PLACEHOLDER_HOSTS = ["your-project-ref.supabase.co", "example.supabase.co"];
const PLACEHOLDER_KEYS = ["your-supabase-anon-key", "your-anon-key"];

export function getSupabaseConfigStatus(): {
  configured: boolean;
  reason?: string;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return {
      configured: false,
      reason:
        "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment variables.",
    };
  }

  try {
    const parsed = new URL(url);
    if (PLACEHOLDER_HOSTS.includes(parsed.hostname)) {
      return {
        configured: false,
        reason: "NEXT_PUBLIC_SUPABASE_URL still contains the placeholder value from .env.example.",
      };
    }
  } catch {
    return {
      configured: false,
      reason: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL.",
    };
  }

  if (PLACEHOLDER_KEYS.includes(anonKey)) {
    return {
      configured: false,
      reason:
        "NEXT_PUBLIC_SUPABASE_ANON_KEY still contains the placeholder value from .env.example.",
    };
  }

  return { configured: true };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigStatus().configured;
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const status = getSupabaseConfigStatus();
  if (!status.configured) {
    throw new Error(
      status.reason ??
        "Supabase environment variables are not configured. Check .env.local against .env.example."
    );
  }

  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
  };
}

export function getAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}
