import { Skeleton } from "@/components/ui/skeleton";

export default function BookingsLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading bookings">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>

      <div className="nexora-panel rounded-2xl p-4 grid gap-3 lg:grid-cols-12">
        <Skeleton className="h-10 rounded-xl lg:col-span-5" />
        <Skeleton className="h-10 rounded-xl lg:col-span-4" />
        <Skeleton className="h-10 rounded-xl lg:col-span-3" />
      </div>

      <div className="nexora-panel rounded-2xl overflow-hidden p-6 space-y-4">
        <div className="grid grid-cols-5 gap-4 pb-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-16 ml-auto" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 py-2.5">
            <div className="space-y-2 w-28">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-36" />
            </div>
            <Skeleton className="h-8 w-28 rounded-lg hidden md:block" />
            <Skeleton className="h-5 w-20 rounded-full hidden sm:block" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
