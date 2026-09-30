"use client";

import { useId, useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setStatusAction } from "@/actions/anime";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WATCH_STATUSES, WATCH_STATUS_LABELS, type WatchStatus } from "@/types/anime";

export function StatusPicker({
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  disabled,
  className,
  ...props
}: {
  id?: string;
  name?: string;
  value?: WatchStatus;
  defaultValue?: WatchStatus;
  onValueChange?: (value: WatchStatus) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Select
      name={name}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      onValueChange={(v) => onValueChange?.(WATCH_STATUSES.find((s) => s === v) ?? "plan_to_watch")}
    >
      <SelectTrigger id={id} className={cn("min-w-44 font-semibold data-[size=default]:h-10", className)} {...props}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {WATCH_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {WATCH_STATUS_LABELS[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function StatusSelect({ malId, status }: { malId: number; status: WatchStatus }) {
  const id = useId();
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [, startTransition] = useTransition();

  function change(next: WatchStatus) {
    startTransition(async () => {
      setOptimistic(next);
      try {
        await setStatusAction(malId, next);
      } catch {
        toast.error("Impossibile cambiare stato, riprova");
      }
    });
  }

  return (
    <div className="flex items-center gap-2.5 max-sm:w-full">
      <Label htmlFor={id} className="text-muted-foreground">
        Stato
      </Label>
      <StatusPicker id={id} value={optimistic} onValueChange={change} className="max-sm:flex-1" />
    </div>
  );
}
