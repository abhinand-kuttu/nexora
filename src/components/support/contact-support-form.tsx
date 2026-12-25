"use client";

import { useActionState } from "react";
import {
  Building2,
  Mail,
  MessageSquare,
  Phone,
  Send,
  User,
} from "lucide-react";
import { submitSupportRequestAction } from "@/lib/actions/support";
import type { SupportTopic } from "@/types/database";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const SUPPORT_TOPIC_OPTIONS: { value: SupportTopic; label: string }[] = [
  { value: "general", label: "General Question" },
  { value: "onboarding", label: "Business Onboarding & Setup" },
  { value: "billing", label: "Pricing, Subscription & Wallet Billing" },
  { value: "whatsapp", label: "Meta WhatsApp & Weekly Reports" },
  { value: "technical", label: "Technical Issue" },
];

export function ContactSupportForm({
  defaultName = "",
  defaultEmail = "",
  defaultPhone = "",
  defaultBusinessName = "",
  defaultBusinessId = "",
  defaultTopic = "general",
}: {
  defaultName?: string;
  defaultEmail?: string;
  defaultPhone?: string;
  defaultBusinessName?: string;
  defaultBusinessId?: string;
  defaultTopic?: SupportTopic;
}) {
  const [state, action, isPending] = useActionState(
    submitSupportRequestAction,
    null
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Send a support request</CardTitle>
        <CardDescription>
          Questions about onboarding, ₹2,499/mo NEXORA PRO pricing, or Meta
          WhatsApp setup? Submit your inquiry directly to the Nexora support
          team.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form action={action} className="space-y-4">
          {defaultBusinessId && (
            <input type="hidden" name="businessId" value={defaultBusinessId} />
          )}

          {state?.error && (
            <Alert variant="error" title="Could not submit support request">
              {state.error}
            </Alert>
          )}

          {state?.success && state.message && (
            <Alert variant="success" title="Support request submitted">
              {state.message}
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Your Name"
              name="name"
              type="text"
              autoComplete="name"
              defaultValue={defaultName}
              placeholder="Aarav Mehta"
              minLength={2}
              maxLength={100}
              required
              leftIcon={<User className="h-4 w-4" />}
              error={state?.fieldErrors?.name?.[0]}
            />

            <Input
              label="Work Email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={defaultEmail}
              placeholder="owner@sparklewash.in"
              minLength={5}
              maxLength={160}
              required
              leftIcon={<Mail className="h-4 w-4" />}
              error={state?.fieldErrors?.email?.[0]}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Phone / WhatsApp Number"
              name="phone"
              type="tel"
              autoComplete="tel"
              defaultValue={defaultPhone}
              placeholder="+91 98765 43210"
              maxLength={32}
              leftIcon={<Phone className="h-4 w-4" />}
              hint="Optional — helps us reach you faster during IST hours."
              error={state?.fieldErrors?.phone?.[0]}
            />

            <Input
              label="Business Name"
              name="businessName"
              type="text"
              autoComplete="organization"
              defaultValue={defaultBusinessName}
              placeholder="Sparkle Auto Spa"
              maxLength={120}
              leftIcon={<Building2 className="h-4 w-4" />}
              hint="Optional for pre-signup inquiries."
              error={state?.fieldErrors?.businessName?.[0]}
            />
          </div>

          <Select
            label="Topic"
            name="topic"
            defaultValue={defaultTopic}
            required
            options={SUPPORT_TOPIC_OPTIONS}
            error={state?.fieldErrors?.topic?.[0]}
          />

          <Input
            label="Subject"
            name="subject"
            type="text"
            placeholder="Need walkthrough for onboarding and WhatsApp template setup"
            minLength={3}
            maxLength={160}
            required
            leftIcon={<MessageSquare className="h-4 w-4" />}
            error={state?.fieldErrors?.subject?.[0]}
          />

          <Textarea
            label="Message"
            name="message"
            rows={5}
            placeholder="Share details about your business workflow, onboarding timeline, billing question, or technical issue..."
            minLength={10}
            maxLength={2000}
            required
            error={state?.fieldErrors?.message?.[0]}
            hint="Please include at least 10 characters so our team can respond accurately."
          />

          <Button
            type="submit"
            size="lg"
            className="w-full"
            isLoading={isPending}
            loadingText="Sending support request..."
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Submit Support Request
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
