"use client";

const RAZORPAY_CHECKOUT_SCRIPT_URL =
  "https://checkout.razorpay.com/v1/checkout.js";

export interface RazorpayCheckoutSuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutErrorResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (
    event: "payment.failed",
    handler: (response: RazorpayCheckoutErrorResponse) => void
  ) => void;
}

type RazorpayConstructor = new (
  options: Record<string, unknown>
) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

export interface RazorpayCheckoutOptions {
  keyId: string;
  name: string;
  description: string;
  orderId?: string;
  subscriptionId?: string;
  amountPaise?: number;
  currency?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  themeColor?: string;
  onSuccess: (response: RazorpayCheckoutSuccessResponse) => void;
  onDismiss?: () => void;
  onError?: (message: string) => void;
}

let pendingScriptPromise: Promise<boolean> | null = null;

/**
 * Dynamically loads Razorpay Standard Checkout ONLY when triggered by a user click.
 * Never call this on initial page load.
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  if (typeof window.Razorpay === "function") {
    return Promise.resolve(true);
  }

  if (pendingScriptPromise) {
    return pendingScriptPromise;
  }

  pendingScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    );

    const handleLoad = () => {
      const loaded = typeof window.Razorpay === "function";
      if (!loaded) {
        pendingScriptPromise = null;
      }
      resolve(loaded);
    };

    const handleError = () => {
      pendingScriptPromise = null;
      resolve(false);
    };

    if (existing) {
      if (typeof window.Razorpay === "function") {
        resolve(true);
        return;
      }
      existing.addEventListener("load", handleLoad, { once: true });
      existing.addEventListener("error", handleError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.dataset.razorpayCheckout = "true";
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.body.appendChild(script);
  });

  return pendingScriptPromise;
}

/**
 * Opens Razorpay Standard Checkout in either Order mode (`orderId`) or
 * Subscription mode (`subscriptionId`). `keyId` must always come from the server action.
 */
export async function openRazorpayStandardCheckout(
  options: RazorpayCheckoutOptions
): Promise<{ opened: boolean; error?: string }> {
  if (!options.orderId && !options.subscriptionId) {
    return {
      opened: false,
      error: "Missing Razorpay order ID or subscription ID.",
    };
  }

  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || typeof window.Razorpay !== "function") {
    return {
      opened: false,
      error:
        "Unable to load Razorpay Checkout. Check your internet connection or browser extensions and try again.",
    };
  }

  const checkoutConfig: Record<string, unknown> = {
    key: options.keyId,
    name: options.name,
    description: options.description,
    currency: options.currency ?? "INR",
    theme: {
      color: options.themeColor ?? "#2563EB",
    },
    handler: (response: RazorpayCheckoutSuccessResponse) => {
      options.onSuccess(response);
    },
    modal: {
      ondismiss: () => {
        options.onDismiss?.();
      },
    },
  };

  if (options.orderId) {
    checkoutConfig.order_id = options.orderId;
    if (typeof options.amountPaise === "number") {
      checkoutConfig.amount = options.amountPaise;
    }
  } else if (options.subscriptionId) {
    checkoutConfig.subscription_id = options.subscriptionId;
  }

  if (options.prefill) {
    checkoutConfig.prefill = options.prefill;
  }

  if (options.notes) {
    checkoutConfig.notes = options.notes;
  }

  try {
    const instance = new window.Razorpay(checkoutConfig);
    if (options.onError) {
      instance.on("payment.failed", (response) => {
        const message =
          response?.error?.description ||
          "Razorpay reported that the payment could not be completed.";
        options.onError?.(message);
      });
    }
    instance.open();
    return { opened: true };
  } catch (err) {
    return {
      opened: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to initialize Razorpay Standard Checkout.",
    };
  }
}
