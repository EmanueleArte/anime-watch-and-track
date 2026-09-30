import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AIRING_STATUS_LABELS, type AiringStatus } from "@/types/anime";

const STYLES: Record<AiringStatus, string> = {
  airing: "bg-success-soft text-success",
  finished: "bg-secondary text-muted-foreground",
  upcoming: "bg-warning-soft text-warning",
};

export function AiringBadge({ status, className }: { status: AiringStatus; className?: string }) {
  return (
    <Badge className={cn("font-semibold", STYLES[status], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {AIRING_STATUS_LABELS[status]}
    </Badge>
  );
}
