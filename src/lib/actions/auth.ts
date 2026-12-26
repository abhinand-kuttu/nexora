"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAppBaseUrl, isSupabaseConfigured } from "@/lib/supabase/env";
import {
  isValidEmail,
  sanitizeRedirectPath,
  validatePasswordStrength,
} from "@/lib/validation";
import { ACTIVE_BUSINESS_COOKIE, getUserMemberships } from "@/lib/data/workspace";
import type { ActionResult } from "@/types/nexora";

export async function signInAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error:
        "Supabase environment variables are not configured. Copy .env.example to .env.local and add your Supabase project URL and anon key.",
    };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const nextPath = sanitizeRedirectPath(
    String(formData.get("next") ?? ""),
    "/dashboard"
  );

  if (!isValidEmail(email)) {
    return {
      success: false,
      error: "Please enter a valid email address.",
      fieldErrors: { email: ["Enter a valid email address."] },
    };
  }

  if (!password) {
    return {
      success: false,
      error: "Please enter your password.",
      fieldErrors: { password: ["Password is required."] },
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return {
      success: false,
      error:
        error?.message === "Invalid login credentials"
          ? "Invalid email or password. Please check your credentials and try again."
          : error?.message ?? "Unable to sign in. Please try again.",
    };
  }

  const memberships = await getUserMemberships(data.user.id);
  if (memberships.length === 0) {
    redirect("/onboarding");
  }

  redirect(nextPath);
}

export async function signUpAction(
  _prevState: ActionResult<{ requiresEmailVerification?: boolean; email?: string }> | null,
  formData: FormData
): Promise<ActionResult<{ requiresEmailVerification?: boolean; email?: string }>> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error:
        "Supabase environment variables are not configured. Copy .env.example to .env.local and add your Supabase project URL and anon key.",
    };
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  const fieldErrors: Record<string, string[]> = {};
  if (fullName.length < 2) {
    fieldErrors.fullName = ["Owner name must be at least 2 characters."];
  }
  if (!isValidEmail(email)) {
    fieldErrors.email = ["Please enter a valid email address."];
  }
  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    fieldErrors.password = [passwordError];
  }
  if (password !== confirmPassword) {
    fieldErrors.confirmPassword = ["Passwords do not match."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      error: "Please fix the highlighted fields to continue.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const appUrl = getAppBaseUrl();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone,
      },
      emailRedirectTo: `${appUrl}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    const isRateLimit =
      error.message.toLowerCase().includes("rate limit") ||
      error.code === "over_email_send_rate_limit";
    return {
      success: false,
      error: isRateLimit
        ? "Verification email limit reached (Supabase allows 2 emails/hour without custom SMTP). Please wait up to 1 hour before retrying."
        : error.message,
    };
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      success: false,
      error:
        "An account with this email already exists. Sign in or use Forgot Password to recover access.",
    };
  }

  if (data.session) {
    redirect("/onboarding");
  }

  return {
    success: true,
    message:
      "Your owner account was created. Check your email inbox and open the confirmation link to complete business onboarding.",
    data: {
      requiresEmailVerification: true,
      email,
    },
  };
}

export async function forgotPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error:
        "Supabase environment variables are not configured. Copy .env.example to .env.local first.",
    };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return {
      success: false,
      error: "Please enter a valid email address.",
      fieldErrors: { email: ["Enter a valid email address."] },
    };
  }

  const supabase = await createServerSupabaseClient();
  const appUrl = getAppBaseUrl();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
  });

  if (error) {
    const isRateLimit =
      error.message.toLowerCase().includes("rate limit") ||
      error.code === "over_email_send_rate_limit";
    return {
      success: false,
      error: isRateLimit
        ? "Email reset limit reached (Supabase allows 2 emails/hour without custom SMTP). Please wait up to 1 hour before retrying, or configure Custom SMTP in Supabase Auth."
        : error.message,
    };
  }

  return {
    success: true,
    message:
      "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.",
  };
}

export async function resetPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Supabase environment variables are not configured.",
    };
  }

  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    return {
      success: false,
      error: passwordError,
      fieldErrors: { password: [passwordError] },
    };
  }
  if (password !== confirmPassword) {
    return {
      success: false,
      error: "Passwords do not match.",
      fieldErrors: { confirmPassword: ["Passwords do not match."] },
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error:
        "Your password recovery session has expired or is missing. Request a new password reset link.",
    };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  }

  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_BUSINESS_COOKIE);
  redirect("/login");
}
