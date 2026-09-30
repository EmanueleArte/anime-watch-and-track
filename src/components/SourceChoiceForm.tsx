"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { chooseSourceAction } from "@/actions/streaming";
import type { StreamLanguage, StreamProvider } from "@/types/anime";
import { SubmitButton } from "./SubmitButton";

export function SourceChoiceForm({
  malId,
  language,
  provider,
  source,
  doneHref,
  current,
}: {
  malId: number;
  language: StreamLanguage;
  provider: StreamProvider;
  source: { ref: string; title: string };
  doneHref: string;
  current: boolean;
}) {
  const router = useRouter();
  const [, action] = useActionState(async (_prev: unknown, formData: FormData) => {
    const state = await chooseSourceAction(null, formData);
    if (state?.ok) {
      toast.success(state.message);
      router.replace(doneHref);
    } else if (state) toast.error(state.message);
    return state;
  }, null);

  return (
    <form action={action}>
      <input type="hidden" name="malId" value={malId} />
      <input type="hidden" name="language" value={language} />
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="ref"value={source.ref} />
      <input type="hidden" name="title" value={source.title} />
      <SubmitButton
        variant={current ? "secondary" : "outline"}
        size="lg"
        pendingLabel="Verifico…"
        aria-label={`Usa ${source.title}`}
      >
        {current && <CheckIcon data-icon="inline-start" />}
        {current ? "In uso" : "Usa questa"}
      </SubmitButton>
    </form>
  );
}
