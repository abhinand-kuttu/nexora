"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard route error:", error);
  }, [error]);

  return (
    <div className="py-12">
      <Card className="mx-auto max-w-lg">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Unable to load workspace view
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {error.message ||
                "An unexpected error occurred while reading your workspace data."}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button onClick={reset} variant="primary" size="md">
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 transition-colors"
            >
              Overview
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
