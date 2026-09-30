"use client";

import { useActionState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { addAnimeAction, type ActionState } from "@/actions/anime";
import { StatusPicker } from "./StatusSelect";
import { SubmitButton } from "./SubmitButton";

async function addWithToast(prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await addAnimeAction(prev, formData);
  if (state?.ok) toast.success(state.message);
  return state;
}

export function AddToListForm({ malId }: { malId: number }) {
  const [state, formAction] = useActionState(addWithToast, null);

  return (
    <form action={formAction} className="mt-auto flex flex-wrap items-center gap-2">
      <input type="hidden" name="malId" value={malId} />
      <StatusPicker name="status" defaultValue="plan_to_watch" aria-label="Stato" className="max-sm:min-w-0 max-sm:flex-1" />
      <SubmitButton size="lg" pendingLabel="Aggiungo…">
        <PlusIcon data-icon="inline-start" />
        Aggiungi
      </SubmitButton>
      {state && !state.ok && (
        <p className="basis-full text-sm text-destructive" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
