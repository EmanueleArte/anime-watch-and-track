"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { addSiteAction, editSiteAction, type SiteFormState } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STREAM_ENGINES, STREAM_ENGINE_LABELS, type StreamSite } from "@/types/anime";
import { SubmitButton } from "./SubmitButton";

/** Adds a site, or edits `site` when given. `children` is the button that opens the dialog. */
export function SiteFormDialog({ site, children }: { site?: StreamSite; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{site ? "Modifica fonte" : "Aggiungi fonte"}</DialogTitle>
          <DialogDescription>
            {site
              ? `Sito di tipo ${STREAM_ENGINE_LABELS[site.engine]}. Le scelte già fatte per gli anime restano valide.`
              : "Funzionano solo i siti con la stessa struttura di AnimeWorld o AnimeUnity, per esempio un loro nuovo indirizzo."}
          </DialogDescription>
        </DialogHeader>
        <SiteForm site={site} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SiteForm({ site, onDone }: { site?: StreamSite; onDone: () => void }) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  // Controlled, so that React's form reset after the action keeps what was typed.
  const [name, setName] = useState(site?.name ?? "");
  const [url, setUrl] = useState(site?.url ?? "");
  const [state, action] = useActionState(async (prev: SiteFormState, formData: FormData) => {
    const next = await (site ? editSiteAction : addSiteAction)(prev, formData);
    if (next?.ok) {
      toast.success(next.message);
      onDone();
    }
    return next;
  }, null);
  const errors = state?.errors;

  useEffect(() => {
    if (errors?.name) nameRef.current?.focus();
    else if (errors?.url) urlRef.current?.focus();
  }, [errors]);

  return (
    <form action={action} noValidate className="grid gap-4">
      {site && <input type="hidden" name="id" value={site.id} />}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Nome</Label>
        <Input
          ref={nameRef}
          id={`${id}-name`}
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          className="h-11"
          aria-invalid={!!errors?.name}
          aria-describedby={errors?.name ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`} message={errors?.name} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-url`}>Indirizzo</Label>
        <Input
          ref={urlRef}
          id={`${id}-url`}
          name="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://www.esempio.it"
          className="h-11"
          aria-invalid={!!errors?.url}
          aria-describedby={errors?.url ? `${id}-url-error` : undefined}
        />
        <FieldError id={`${id}-url-error`} message={errors?.url} />
      </div>
      {!site && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-engine`}>Tipo di sito</Label>
          <Select name="engine" defaultValue={STREAM_ENGINES[0]}>
            <SelectTrigger id={`${id}-engine`} className="w-full data-[size=default]:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STREAM_ENGINES.map((engine) => (
                <SelectItem key={engine} value={engine}>
                  Come {STREAM_ENGINE_LABELS[engine]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError id={`${id}-engine-error`} message={errors?.engine} />
        </div>
      )}
      {state && !state.ok && state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" size="lg">
            Annulla
          </Button>
        </DialogClose>
        <SubmitButton size="lg" pendingLabel="Salvo…">
          {site ? "Salva" : "Aggiungi"}
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
