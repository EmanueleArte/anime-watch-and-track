import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SearchLoading() {
  return (
    <div aria-busy="true" aria-label="Caricamento risultati">
      <Skeleton className="mb-7 h-10 w-72 max-w-full" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,400px),1fr))] gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <Card key={i} className="flex-row gap-4 p-3.5 shadow-sm max-sm:gap-3.5 max-sm:p-3">
            <Skeleton className="aspect-2/3 w-33 shrink-0 rounded-lg max-sm:w-26" />
            <div className="flex flex-1 flex-col gap-3">
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
              <div className="flex gap-1.5">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              <Skeleton className="h-14 w-full" />
              <Skeleton className="mt-auto h-10 w-3/4" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
