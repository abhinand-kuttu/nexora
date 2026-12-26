import { useId } from "react";
import Link from "next/link";

export function NexoraLogo({
  href = "/",
  compact = false,
}: {
  href?: string;
  compact?: boolean;
}) {
  const gradientId = useId().replace(/:/g, "");

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 group focus:outline-none"
    >
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 p-[1px] shadow-md shadow-blue-600/15 dark:shadow-lg dark:shadow-blue-950/60 transition-transform duration-200 group-hover:scale-105">
        <span className="flex h-full w-full items-center justify-center rounded-[11px] bg-slate-950 dark:bg-[#0B1120]">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-blue-400"
          >
            <path
              d="M4 17.5V6.5L12 14.5L20 6.5V17.5"
              stroke={`url(#${gradientId})`}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="18.5" r="1.5" fill="#38BDF8" />
            <defs>
              <linearGradient
                id={gradientId}
                x1="4"
                y1="6.5"
                x2="20"
                y2="17.5"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#38BDF8" />
                <stop offset="0.5" stopColor="#3B82F6" />
                <stop offset="1" stopColor="#818CF8" />
              </linearGradient>
            </defs>
          </svg>
        </span>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-semibold tracking-tight text-slate-900 dark:text-white">
            Nexora
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
            SaaS Platform
          </span>
        </span>
      )}
    </Link>
  );
}
