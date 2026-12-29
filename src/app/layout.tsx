import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/ui/theme-provider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("nexora-theme");if(t==="light"){document.documentElement.classList.remove("dark");}else{document.documentElement.classList.add("dark");}}catch(e){document.documentElement.classList.add("dark");}})();`;

const APP_BASE_URL = (() => {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
})();

export const metadata: Metadata = {
  metadataBase: APP_BASE_URL,
  title: {
    default: "Nexora — Multi-Tenant Business Operations Platform",
    template: "%s | Nexora",
  },
  description:
    "Modern multi-tenant SaaS platform for service businesses — featuring tenant-isolated operations, post-wash customer alerts (WhatsApp or SMS), downloadable CSV sales reports, 14-day retention campaigns, and transparent billing.",
  openGraph: {
    title: "Nexora — Multi-Tenant Business Operations Platform",
    description:
      "Manage bookings, customers, payments, post-wash customer alerts (WhatsApp or SMS), downloadable CSV sales reports, and 14-day retention in one tenant-isolated SaaS command center.",
    type: "website",
    siteName: "Nexora",
  },
  twitter: {
    card: "summary_large_image",
    title: "Nexora — Multi-Tenant Business Operations Platform",
    description:
      "Tenant-isolated SaaS operations platform for modern service businesses.",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)] selection:bg-blue-500/25 selection:text-blue-950 dark:selection:text-white transition-colors duration-200">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
