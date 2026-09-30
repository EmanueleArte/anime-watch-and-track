import { Skeleton } from "@/components/ui/skeleton";

export default function AnimeLoading() {
  return (
    <div aria-busy="true" aria-label="Caricamento anime">
      <div className="mb-10 flex gap-8 max-sm:flex-col max-sm:gap-5">
        <Skeleton className="aspect-2/3 w-55 shrink-0 rounded-2xl max-sm:w-40" />
        <div className="flex flex-1 flex-col gap-3">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-5 w-1/3" />
          <div className="my-2 flex flex-wrap gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-28 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-10 w-80 max-w-full" />
          <Skeleton className="h-24 w-full max-w-[70ch]" />
        </div>
      </div>
      <Skeleton className="mb-4 h-7 w-32" />
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
