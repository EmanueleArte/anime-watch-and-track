import { Skeleton } from "@/components/ui/skeleton";

export default function WatchLoading() {
  return (
    <div className="mx-auto max-w-[960px]" aria-busy="true" aria-label="Caricamento episodio">
      <Skeleton className="mb-3 h-10 w-48" />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-72 max-w-full" />
        </div>
        <Skeleton className="h-12 w-56 rounded-lg" />
      </div>
      <Skeleton className="aspect-video w-full rounded-xl" />
      <div className="mt-4 flex gap-2">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}
