"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, Mail, Phone, Save, User } from "lucide-react";
import {
  updateAccountPasswordAction,
  updateAccountProfileAction,
} from "@/lib/actions/settings";
import type { BusinessMemberRole, ProfileRow } from "@/types/database";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function AccountSettingsForm({
  profile,
  email,
  activeRole,
}: {
  profile: ProfileRow;
  email: string;
  activeRole: BusinessMemberRole;
}) {
  const [profileState, profileAction, profilePending] = useActionState(
    updateAccountProfileAction,
    null
  );
  const [passwordState, passwordAction, passwordPending] = useActionState(
    updateAccountPasswordAction,
    null
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Personal Profile */}
      <form action={profileAction}>
        <Card className="h-full flex flex-col justify-between">
          <div>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Account Details</CardTitle>
                  <CardDescription>
                    Your personal Nexora login profile across all business
                    workspaces.
                  </CardDescription>
                </div>
                <Badge variant="brand" className="capitalize">
                  {activeRole}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {profileState?.error && (
                <Alert variant="error" title="Update failed">
                  {profileState.error}
                </Alert>
              )}
              {profileState?.success && profileState.message && (
                <Alert variant="success" title="Profile saved">
                  {profileState.message}
                </Alert>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-1 dark:border-slate-800 dark:bg-[#0A1120]/90">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Supabase Auth User ID
                </p>
                <p className="font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
                  {profile.id}
                </p>
              </div>

              <Input
                label="Account Email"
                value={email}
                disabled
                leftIcon={<Mail className="h-4 w-4" />}
                hint="Primary authentication email managed via Supabase Auth."
              />

              <Input
                label="Full Name"
                name="fullName"
                defaultValue={profile.full_name}
                required
                leftIcon={<User className="h-4 w-4" />}
                error={profileState?.fieldErrors?.fullName?.[0]}
              />

              <Input
                label="Personal Phone"
                name="phone"
                type="tel"
                defaultValue={profile.phone}
                placeholder="+1 555 234 5678"
                leftIcon={<Phone className="h-4 w-4" />}
                error={profileState?.fieldErrors?.phone?.[0]}
              />
            </CardContent>
          </div>

          <CardFooter>
            <span className="text-xs text-slate-500">
              Scoped to your user ID
            </span>
            <Button
              type="submit"
              isLoading={profilePending}
              loadingText="Saving..."
            >
              <Save className="h-4 w-4" />
              Save account details
            </Button>
          </CardFooter>
        </Card>
      </form>

      {/* Password & Security */}
      <form action={passwordAction}>
        <Card className="h-full flex flex-col justify-between">
          <div>
            <CardHeader>
              <CardTitle>Password &amp; Security</CardTitle>
              <CardDescription>
                Update your authentication password. Changes apply immediately
                through Supabase Auth.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {passwordState?.error && (
                <Alert variant="error" title="Password update failed">
                  {passwordState.error}
                </Alert>
              )}
              {passwordState?.success && passwordState.message && (
                <Alert variant="success" title="Security updated">
                  {passwordState.message}
                </Alert>
              )}

              <Input
                label="New Password"
                name="newPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimum 8 characters with letters & numbers"
                required
                leftIcon={<Lock className="h-4 w-4" />}
                error={passwordState?.fieldErrors?.newPassword?.[0]}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="rounded-md p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 focus:outline-none cursor-pointer"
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
                placeholder="Re-enter new password"
                required
                leftIcon={<Lock className="h-4 w-4" />}
                error={passwordState?.fieldErrors?.confirmPassword?.[0]}
              />
            </CardContent>
          </div>

          <CardFooter>
            <span className="text-xs text-slate-500">
              Minimum 8 chars · letters &amp; digits
            </span>
            <Button
              type="submit"
              variant="secondary"
              isLoading={passwordPending}
              loadingText="Updating..."
            >
              <KeyRound className="h-4 w-4" />
              Update password
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
