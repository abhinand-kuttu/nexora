"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { resetPasswordAction } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function ResetPasswordForm({ hasSession }: { hasSession: boolean }) {
  const [state, action, isPending] = useActionState(resetPasswordAction, null);
  const [showPassword, setShowPassword] = useState(false);

  if (!hasSession) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Recovery link expired</CardTitle>
          <CardDescription>
            Open the password reset link from your email again, or request a new
            link below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="warning" title="No active recovery session">
            For security, password updates require an authenticated recovery
            token from your email link.
          </Alert>
          <Link
            href="/forgot-password"
            className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white hover:from-blue-500 hover:to-indigo-500"
          >
            Request new reset link
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Set a new password</CardTitle>
        <CardDescription>
          Choose a strong password for your Nexora business owner account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          {state?.error && (
            <Alert variant="error" title="Unable to update password">
              {state.error}
            </Alert>
          )}

          <Input
            label="New Password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Minimum 8 characters with letters & numbers"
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

          <Input
            label="Confirm New Password"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            required
            leftIcon={<Lock className="h-4 w-4" />}
            error={state?.fieldErrors?.confirmPassword?.[0]}
          />

          <Button
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isPending}
            loadingText="Updating password..."
          >
            <KeyRound className="h-4 w-4" />
            Save new password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
