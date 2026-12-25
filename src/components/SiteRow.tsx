"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ArrowDownIcon, ArrowUpIcon, CircleAlertIcon, CircleCheckIcon, PencilIcon, PlugZapIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { deleteSiteAction, moveSiteAction, setSiteEnabledAction, testSiteAction } from "@/actions/settings";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { STREAM_ENGINE_LABELS, type StreamSite } from "@/types/anime";
import { SiteFormDialog } from "./SiteFormDialog";
import { SubmitButton } from "./SubmitButton";

const FAILED = "Salvataggio non riuscito, riprova";

export function SiteRow({ site, first, last }: { site: StreamSite; first: boolean; last: boolean }) {
  const [enabled, setEnabled] = useOptimistic(site.enabled);
  const [, startToggle] = useTransition();
  const [moving, startMove] = useTransition();
  const [testing, startTest] = useTransition();
  const [test, setTest] = useState<{ url: string; ok: boolean; message: string } | null>(null);
  // A result about the previous address says nothing about the new one.
  const result = test?.url === site.url ? test : null;

  function toggle(next: boolean) {
    startToggle(async () => {
      setEnabled(next);
      try {
        await setSiteEnabledAction(site.id, next);
      } catch {
        toast.error(FAILED);
      }
    });
  }

  function move(direction: "up" | "down") {
    if (moving) return;
    startMove(async () => {
      try {
        await moveSiteAction(site.id, direction);
      } catch {
        toast.error(FAILED);
      }
    });
  }

  function runTest() {
    startTest(async () => {
      const state = await testSiteAction(site.id).catch(() => null);
      setTest({ url: site.url, ok: state?.ok ?? false, message: state?.message ?? "Prova non riuscita, riprova" });
    });
  }

  async function remove() {
    try {
      await deleteSiteAction(site.id);
      toast.success("Fonte eliminata");
    } catch {
      toast.error("Eliminazione non riuscita, riprova");
    }
  }

  return (
    <li className="px-3.5 py-3 sm:px-4">
      <div className="flex items-center gap-3">
        <div className={cn("min-w-0 flex-1 transition-opacity", !enabled && "opacity-60")}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
            <span className="min-w-0 break-words">{site.name}</span>
            {site.name !== STREAM_ENGINE_LABELS[site.engine] && (
              <Badge variant="secondary">Come {STREAM_ENGINE_LABELS[site.engine]}</Badge>
            )}
          </p>
          <p className="mt-0.5 text-sm break-all text-muted-foreground">{site.url}</p>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
          <span aria-hidden>{enabled ? "Attiva" : "Disattivata"}</span>
          <Switch checked={enabled} onCheckedChange={toggle} aria-label={`Usa ${site.name}`} />
        </label>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="lg" onClick={runTest} disabled={testing} aria-busy={testing} aria-label={`Prova ${site.name}`}>
          {testing ? <Spinner aria-hidden="true" /> : <PlugZapIcon data-icon="inline-start" className="max-sm:hidden" />}
          {testing ? "Provo…" : "Prova"}
        </Button>
        <SiteFormDialog site={site}>
          <Button variant="outline" size="lg" aria-label={`Modifica ${site.name}`}>
            <PencilIcon data-icon="inline-start" className="max-sm:hidden" />
            Modifica
          </Button>
        </SiteFormDialog>
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="icon-lg" disabled={first} onClick={() => move("up")} aria-label={`Sposta su ${site.name}`}>
            <ArrowUpIcon />
          </Button>
          <Button variant="ghost" size="icon-lg" disabled={last} onClick={() => move("down")} aria-label={`Sposta giù ${site.name}`}>
            <ArrowDownIcon />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon-lg" className="text-destructive" aria-label={`Elimina ${site.name}`}>
                <Trash2Icon />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent size="sm">
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-destructive/10 text-destructive">
                  <Trash2Icon />
                </AlertDialogMedia>
                <AlertDialogTitle>Eliminare la fonte?</AlertDialogTitle>
                <AlertDialogDescription>
                  &ldquo;{site.name}&rdquo; verrà eliminata, insieme agli abbinamenti con i tuoi anime. Per una pausa basta disattivarla.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <form action={remove} className="contents">
                <AlertDialogFooter>
                  <AlertDialogCancel>Annulla</AlertDialogCancel>
                  <SubmitButton variant="destructive" pendingLabel="Elimino…">
                    Elimina
                  </SubmitButton>
                </AlertDialogFooter>
              </form>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div role="status">
        {result && !testing && (
          <p className={cn("mt-2 flex items-start gap-1.5 text-sm", result.ok ? "text-success" : "text-destructive")}>
            {result.ok ? (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            ) : (
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            {result.message}
          </p>
        )}
      </div>
    </li>
  );
}
