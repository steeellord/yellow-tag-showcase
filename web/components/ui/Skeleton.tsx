export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton-shimmer rounded-2xl ${className}`} />;
}

export function RideCardSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5">
      <div className="mb-3 flex items-start justify-between">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-16" />
          </div>
        </div>
        <Skeleton className="h-5 w-14" />
      </div>
      <Skeleton className="mb-2 h-3.5 w-3/4" />
      <Skeleton className="mb-4 h-3.5 w-2/3" />
      <div className="flex gap-2 border-t border-slate-100 pt-3 dark:border-white/5">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-6 w-16" />
      </div>
    </div>
  );
}

export function ListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ animationDelay: `${i * 120}ms` }} className="skeleton-stagger">
          <RideCardSkeleton />
        </div>
      ))}
    </div>
  );
}
