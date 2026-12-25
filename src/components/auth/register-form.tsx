"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MailCheck,
  Phone,
  User,
} from "lucide-react";
import { signUpAction } from "@/lib/actions/auth";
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

export function RegisterForm() {
  const [state, action, isPending] = useActionState(signUpAction, null);
  const [showPassword, setShowPassword] = useState(false);

  if (state?.success && state.data?.requiresEmailVerification) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-400/25">
            <MailCheck className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Verify your email address
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              We sent a confirmation link to{" "}
              <span className="font-medium text-slate-900 dark:text-slate-200">
                {state.data.email}
              </span>
              . Click the link to verify your account and continue to business
              onboarding.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Return to sign in
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Register Business Owner</CardTitle>
        <CardDescription>
          Step 1 of 2 — Create your owner credentials, then register your
          business workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          {state?.error && (
            <Alert variant="error" title="Unable to create account">
              {state.error}
            </Alert>
          )}

          <Input
            label="Owner Full Name"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder="Alex Morgan"
            required
            leftIcon={<User className="h-4 w-4" />}
            error={state?.fieldErrors?.fullName?.[0]}
          />

          <Input
            label="Owner Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="alex@sparklewash.com"
            required
            leftIcon={<Mail className="h-4 w-4" />}
            error={state?.fieldErrors?.email?.[0]}
          />

          <Input
            label="Phone Number"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="+1 555 234 5678"
            leftIcon={<Phone className="h-4 w-4" />}
            hint="Optional now; confirmed during business setup."
          />

          <Input
            label="Password"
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
            label="Confirm Password"
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            required
            leftIcon={<Lock className="h-4 w-4" />}
            error={state?.fieldErrors?.confirmPassword?.[0]}
          />

          <Button
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isPending}
            loadingText="Creating owner account..."
          >
            Create owner account
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            Sign in instead
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
