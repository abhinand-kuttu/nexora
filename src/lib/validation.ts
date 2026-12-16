const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d][\d\s().-]{5,24}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function isValidTime24h(value: string): boolean {
  return TIME_24H_REGEX.test(value.trim());
}

export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

export interface BusinessRegistrationInput {
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  categoryId: string;
  address: string;
  timezone: string;
  currency: string;
}

export function validateBusinessInput(
  input: BusinessRegistrationInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (input.name.trim().length < 2 || input.name.trim().length > 100) {
    errors.name = ["Business name must be between 2 and 100 characters."];
  }
  if (input.ownerName.trim().length < 2 || input.ownerName.trim().length > 80) {
    errors.ownerName = ["Owner name must be between 2 and 80 characters."];
  }
  if (!isValidEmail(input.email)) {
    errors.email = ["Please enter a valid business email address."];
  }
  if (!isValidPhone(input.phone)) {
    errors.phone = ["Please enter a valid phone number (at least 6 digits)."];
  }
  if (!isValidUuid(input.categoryId)) {
    errors.categoryId = ["Please select a valid business category."];
  }
  if (input.address.trim().length < 5 || input.address.trim().length > 240) {
    errors.address = ["Business address must be between 5 and 240 characters."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}
