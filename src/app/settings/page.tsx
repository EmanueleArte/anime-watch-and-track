import type { Metadata } from "next";
import { PlusIcon, VideoOffIcon } from "lucide-react";
import { SiteFormDialog } from "@/components/SiteFormDialog";
import { SiteRow } from "@/components/SiteRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listSites } from "@/lib/db/queries/sites";

export const metadata: Metadata = { title: "Impostazioni" };

export default function SettingsPage() {
  const sites = listSites();

  return (
    <div className="mx-auto max-w-[800px]">
      <h1 className="mb-6 text-2xl font-bold sm:mb-8 sm:text-4xl">Impostazioni</h1>

      <section aria-labelledby="sites-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 id="sites-heading" className="text-xl font-semibold">
              Fonti video
            </h2>
            <p className="mt-1 text-muted-foreground">
              I siti in cui cercare gli episodi, provati dal primo all&apos;ultimo per tutti gli anime. Se un sito cambia indirizzo, aggiornalo qui.
            </p>
          </div>
          <SiteFormDialog>
            <Button size="lg" className="max-sm:w-full">
              <PlusIcon data-icon="inline-start" />
              Aggiungi fonte
            </Button>
          </SiteFormDialog>
        </div>

        {sites.length === 0 ? (
          <Empty className="border py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <VideoOffIcon />
              </EmptyMedia>
              <EmptyTitle>Nessuna fonte</EmptyTitle>
              <EmptyDescription>Aggiungi un sito per poter guardare gli episodi.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Card className="gap-0 py-0 shadow-sm">
            <ol className="divide-y">
              {sites.map((site, i) => (
                <SiteRow key={site.id} site={site} first={i === 0} last={i === sites.length - 1} />
              ))}
            </ol>
          </Card>
        )}
      </section>
    </div>
  );
}
