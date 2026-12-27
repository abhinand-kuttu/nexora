export interface PublicCompanyProfile {
  brandName: "Nexora";
  legalName: string;
  supportEmail: string | null;
  supportPhone: string | null;
  businessAddress: string | null;
  supportHours: "Mon–Sat, 10:00 AM – 7:00 PM IST";
  websiteUrl: string | null;
  lastUpdated: "December 27, 2026";
}

function readOptionalEnv(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Returns public business & KYC compliance details sourced from optional
 * NEXT_PUBLIC_* environment variables without fabricating contact fields.
 */
export function getPublicCompanyProfile(): PublicCompanyProfile {
  return {
    brandName: "Nexora",
    legalName:
      readOptionalEnv(process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME) ?? "Nexora",
    supportEmail: readOptionalEnv(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
    supportPhone: readOptionalEnv(process.env.NEXT_PUBLIC_SUPPORT_PHONE),
    businessAddress: readOptionalEnv(process.env.NEXT_PUBLIC_BUSINESS_ADDRESS),
    supportHours: "Mon–Sat, 10:00 AM – 7:00 PM IST",
    websiteUrl: readOptionalEnv(process.env.NEXT_PUBLIC_APP_URL),
    lastUpdated: "December 27, 2026",
  };
}
