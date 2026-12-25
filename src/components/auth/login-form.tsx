"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, Mail, ArrowRight } from "lucide-react";
import { signInAction } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const URL_ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed:
    "Verification or recovery link is invalid or expired. Please try again.",
  auth_unavailable:
    "Unable to reach authentication service right now. Please try again in a moment.",
  supabase_not_configured:
    "Supabase environment credentials are missing. Update .env.local to enable authentication.",
};

export function LoginForm({
  nextPath,
  urlError,
}: {
  nextPath?: string;
  urlError?: string;
}) {
  const [state, action, isPending] = useActionState(signInAction, null);
  const [showPassword, setShowPassword] = useState(false);

  const errorMessage =
    state?.error ??
    (urlError
      ? URL_ERROR_MESSAGES[urlError] ?? "Authentication failed. Please sign in again."
      : undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Sign in to Nexora</CardTitle>
        <CardDescription>
          Access your business dashboard and multi-tenant workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <input type="hidden" name="next" value={nextPath ?? "/dashboard"} />

          {errorMessage && (
            <Alert variant="error" title="Sign in failed">
              {errorMessage}
            </Alert>
          )}

          <Input
            label="Work Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="owner@sparklewash.com"
            required
            leftIcon={<Mail className="h-4 w-4" />}
            error={state?.fieldErrors?.email?.[0]}
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              required
              leftIcon={<Lock className="h-4 w-4" />}
              error={state?.fieldErrors?.password?.[0]}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="rounded-md p-1 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 focus:outline-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              }
            />
            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isPending}
            loadingText="Signing in..."
          >
            Sign in
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
          New business owner?{" "}
          <Link
            href="/register"
            className="font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            Create an owner account
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
