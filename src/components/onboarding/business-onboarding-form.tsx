"use client";

import { useActionState, useState } from "react";
import {
  ArrowRight,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Phone,
  Scissors,
  Shirt,
  Sparkles,
  User,
} from "lucide-react";
import { registerBusinessAction } from "@/lib/actions/business";
import { CURRENCY_OPTIONS, TIMEZONE_OPTIONS } from "@/lib/constants/options";
import type {
  BusinessCategoryRow,
  CustomerNotificationChannel,
} from "@/types/database";
import { CustomerChannelSelector } from "@/components/settings/customer-channel-selector";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

function CategoryIcon({ iconKey }: { iconKey: string }) {
  switch (iconKey) {
    case "car":
      return <Car className="h-4 w-4" />;
    case "sparkles":
      return <Sparkles className="h-4 w-4" />;
    case "scissors":
      return <Scissors className="h-4 w-4" />;
    case "shirt":
      return <Shirt className="h-4 w-4" />;
    default:
      return <Building2 className="h-4 w-4" />;
  }
}

export function BusinessOnboardingForm({
  categories,
  defaultOwnerName,
  defaultEmail,
  defaultPhone,
}: {
  categories: BusinessCategoryRow[];
  defaultOwnerName: string;
  defaultEmail: string;
  defaultPhone: string;
}) {
  const [state, action, isPending] = useActionState(registerBusinessAction, null);

  const activeCategory =
    categories.find((c) => c.status === "active") ?? categories[0];
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    activeCategory?.id ?? ""
  );
  const [businessName, setBusinessName] = useState("");
  const [notificationChannel, setNotificationChannel] =
    useState<CustomerNotificationChannel>("whatsapp");
  const [autoAlertEnabled, setAutoAlertEnabled] = useState(true);

  if (categories.length === 0) {
    return (
      <Card>
        <CardContent className="p-8">
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="No business categories found"
            description="Business categories are loaded from your Supabase business_categories table. Run the Phase 1 SQL migration to seed the Car Wash category and extensible vertical definitions."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-xl">Register your business</CardTitle>
            <CardDescription>
              Create your isolated tenant workspace. Every record inside Nexora
              will be scoped to this business&apos;s unique ID.
            </CardDescription>
          </div>
          <Badge variant="brand">Tenant Provisioning</Badge>
        </div>
      </CardHeader>

      <CardContent>
        <form action={action} className="space-y-6">
          <input type="hidden" name="categoryId" value={selectedCategoryId} />

          {state?.error && (
            <Alert variant="error" title="Business registration failed">
              {state.error}
            </Alert>
          )}

          {/* Extensible Business Category Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium tracking-wide text-slate-700 dark:text-slate-300">
                Business Category{" "}
                <span className="text-blue-600 dark:text-blue-400">*</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Extensible category catalog
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {categories.map((category) => {
                const isActive = category.status === "active";
                const isSelected = selectedCategoryId === category.id;

                return (
                  <button
                    key={category.id}
                    type="button"
                    disabled={!isActive}
                    onClick={() => isActive && setSelectedCategoryId(category.id)}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all duration-150 ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/90 ring-1 ring-blue-500/35 dark:border-blue-500/80 dark:bg-blue-500/12 dark:ring-blue-500/40"
                        : isActive
                        ? "border-slate-200 bg-white hover:border-slate-400 dark:border-slate-700/70 dark:bg-[#0B1222]/80 dark:hover:border-slate-500 cursor-pointer"
                        : "border-slate-200/80 bg-slate-50/70 dark:border-slate-800/80 dark:bg-[#090E1B]/60 opacity-60 cursor-not-allowed"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                          isSelected
                            ? "border-blue-200 bg-blue-100 text-blue-600 dark:border-blue-400/30 dark:bg-blue-500/20 dark:text-blue-300"
                            : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700/70 dark:bg-slate-800/80 dark:text-slate-400"
                        }`}
                      >
                        <CategoryIcon iconKey={category.icon_key} />
                      </span>
                      {isActive ? (
                        isSelected ? (
                          <Badge variant="brand">
                            <CheckCircle2 className="h-3 w-3" />
                            Selected
                          </Badge>
                        ) : (
                          <Badge variant="success">Available</Badge>
                        )
                      ) : (
                        <Badge variant="default">
                          <Clock className="h-3 w-3" />
                          Coming Soon
                        </Badge>
                      )}
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {category.name}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {category.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {state?.fieldErrors?.categoryId?.[0] && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {state.fieldErrors.categoryId[0]}
              </p>
            )}
          </div>

          {/* Core Business Information */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Business Name"
              name="name"
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Sparkle Auto Spa & Wash"
              required
              leftIcon={<Building2 className="h-4 w-4" />}
              error={state?.fieldErrors?.name?.[0]}
            />

            <Input
              label="Owner Name"
              name="ownerName"
              type="text"
              defaultValue={defaultOwnerName}
              placeholder="Alex Morgan"
              required
              leftIcon={<User className="h-4 w-4" />}
              error={state?.fieldErrors?.ownerName?.[0]}
            />

            <Input
              label="Business Email"
              name="email"
              type="email"
              defaultValue={defaultEmail}
              placeholder="hello@sparklewash.com"
              required
              leftIcon={<Mail className="h-4 w-4" />}
              error={state?.fieldErrors?.email?.[0]}
            />

            <Input
              label="Phone Number"
              name="phone"
              type="tel"
              defaultValue={defaultPhone}
              placeholder="+91 98765 43210"
              required
              leftIcon={<Phone className="h-4 w-4" />}
              error={state?.fieldErrors?.phone?.[0]}
            />
          </div>

          <div className="space-y-1.5">
            <Textarea
              label="Business Address"
              name="address"
              rows={3}
              placeholder="MG Road, Muvattupuzha, Kerala 686661"
              required
              error={state?.fieldErrors?.address?.[0]}
              hint="Used on invoices, booking confirmations, and branch profile."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Workspace Timezone"
              name="timezone"
              defaultValue="Asia/Kolkata"
              options={TIMEZONE_OPTIONS.map((t) => ({
                value: t.value,
                label: t.label,
              }))}
            />

            <Select
              label="Billing Currency"
              name="currency"
              defaultValue="INR"
              options={CURRENCY_OPTIONS.map((c) => ({
                value: c.value,
                label: c.label,
              }))}
            />
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-[#0A101F]/70">
            <CustomerChannelSelector
              compact
              showAutoAlertToggle={false}
              value={notificationChannel}
              onChange={setNotificationChannel}
              autoAlertEnabled={autoAlertEnabled}
              onAutoAlertChange={setAutoAlertEnabled}
              businessName={businessName}
            />
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Free ₹0 1-tap alerts work immediately after setup. You can switch
              channels or connect automatic API sending anytime in Settings →
              WhatsApp &amp; SMS.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800/80 dark:bg-[#0A101F]/80 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              Your shop workspace, services catalog, and bookings are set up privately for your team.
            </span>
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            isLoading={isPending}
            loadingText="Provisioning workspace..."
          >
            Complete business setup
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
