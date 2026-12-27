"use client";

import { useActionState, useState } from "react";
import { RefreshCwIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { refreshAnimeAction, removeAnimeAction } from "@/actions/anime";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "./SubmitButton";

export function AnimeActions({ malId, title }: { malId: number; title: string }) {
  const [, refreshAction] = useActionState(async () => {
    const state = await refreshAnimeAction(malId);
    if (state?.ok) toast.success(state.message);
    else if (state) toast.error(state.message);
    return state;
  }, null);

  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2">
      <form action={refreshAction} className="contents">
        <SubmitButton variant="outline" size="lg" pendingLabel="Aggiorno…">
          <RefreshCwIcon data-icon="inline-start" />
          Aggiorna dati
        </SubmitButton>
      </form>
      <Button variant="destructive" size="lg" onClick={() => setConfirmOpen(true)}>
        <Trash2Icon data-icon="inline-start" />
        Rimuovi
      </Button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2Icon />
            </AlertDialogMedia>
            <AlertDialogTitle>Rimuovere dalla lista?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{title}&rdquo; verrà rimosso e gli episodi segnati come visti andranno persi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* A plain submit button (not AlertDialogAction) keeps the dialog open while the action runs. */}
          <form action={removeAnimeAction.bind(null, malId)} className="contents">
            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>
              <SubmitButton variant="destructive" className="h-full" pendingLabel="Rimuovo…">
                Rimuovi
              </SubmitButton>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
