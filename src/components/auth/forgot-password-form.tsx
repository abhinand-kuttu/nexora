"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, Send } from "lucide-react";
import { forgotPasswordAction } from "@/lib/actions/auth";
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

export function ForgotPasswordForm() {
  const [state, action, isPending] = useActionState(forgotPasswordAction, null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          Enter the email associated with your Nexora account and we&apos;ll send
          a secure recovery link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          {state?.error && (
            <Alert variant="error" title="Could not send reset email">
              {state.error}
            </Alert>
          )}
          {state?.success && state.message && (
            <Alert variant="success" title="Reset email sent">
              {state.message}
            </Alert>
          )}

          <Input
            label="Account Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="owner@sparklewash.com"
            required
            leftIcon={<Mail className="h-4 w-4" />}
            error={state?.fieldErrors?.email?.[0]}
          />

          <Button
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isPending}
            loadingText="Sending recovery link..."
          >
            <Send className="h-4 w-4" />
            Send password reset link
          </Button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
