import { DollarSign, IndianRupee } from "lucide-react";

/**
 * Renders the appropriate currency symbol icon (`$` for USD, `₹` otherwise).
 */
export function CurrencyIcon({
  currency = "INR",
  className = "h-4 w-4",
}: {
  currency?: string;
  className?: string;
}) {
  if (currency.trim().toUpperCase() === "USD") {
    return <DollarSign className={className} aria-hidden="true" />;
  }

  return <IndianRupee className={className} aria-hidden="true" />;
}
