# CLAUDE.md

Istruzioni per Claude Code su questo repository.

## Progetto

**anime-watch** — web app per tracciare e vedere gli anime visti / in corso / da vedere.

## Stack

- **Framework:** Next.js (App Router) + React 19 + TypeScript
- **Database:** SQLite tramite il modulo built-in `node:sqlite` (`DatabaseSync`), file persistente su disco. Nessuna dipendenza esterna per il DB.
- **UI:** shadcn/ui (stile `radix-nova`, primitive Radix) + Tailwind CSS v4 + icone `lucide-react`. Tema in `src/app/globals.css` (token OKLCH).
- **Runtime:** Node.js >= 24 (serve `node:sqlite` senza flag)
- **Package manager:** pnpm (unico ammesso)

## Regole package manager

- Usare **solo pnpm**. Mai `npm`, `npx` o `yarn`.
  - install: `pnpm install` · aggiungere dipendenza: `pnpm add <pkg>` / `pnpm add -D <pkg>`
  - eseguire binari: `pnpm exec <bin>` o `pnpm dlx <pkg>` (al posto di `npx`)
- Committare `pnpm-lock.yaml`; non creare `package-lock.json` o `yarn.lock`.
- Fissare le versioni in `package.json`: `"packageManager": "pnpm@<versione>"` e `"engines": { "node": ">=24" }`.

## Comandi

```bash
pnpm install        # installa dipendenze
pnpm dev            # next dev
pnpm build          # next build
pnpm start          # next start (produzione)
pnpm test           # test (Vitest)
pnpm lint           # ESLint
pnpm typecheck      # tsc --noEmit
pnpm db:migrate     # applica le migrazioni SQLite
docker compose up -d --build   # build e avvio in container su http://localhost:3000/anime-watch
```

Prima di considerare un task concluso: `pnpm typecheck && pnpm lint && pnpm test`.

## Struttura

```
src/
  app/               # App Router: layout, pagine, route handler
    api/             # route handler (solo se serve un'API HTTP esplicita)
  components/        # componenti React (server di default)
    ui/              # componenti shadcn (generati dalla CLI, modificabili)
  actions/           # Server Actions ("use server")
  lib/
    db/
      index.ts       # connessione SQLite (singleton, import "server-only")
      migrate.ts     # runner migrazioni
      migrations/    # file SQL numerati: 001_init.sql, 002_...
      queries/       # funzioni di accesso ai dati per entità
  types/             # tipi condivisi
data/                # file del database (in .gitignore)
```

## Next.js + React 19 — convenzioni

- L'app è servita sotto **`/anime-watch`** (`basePath` in `next.config.ts`, vale anche in dev). `Link`, `next/form`, `router`, `redirect` e `revalidatePath` vogliono percorsi **senza** prefisso; evitare `<a href="/...">` e `<form action="/...">` nativi, che non lo aggiungono.
- **Server Components di default.** Aggiungere `"use client"` solo ai componenti che servono interattività (stato, eventi, hook del browser), e il più in basso possibile nell'albero.
- Lettura dati: direttamente nei Server Components chiamando le funzioni in `lib/db/queries/`. Niente fetch verso la propria API per leggere dati.
- Scrittura dati: **Server Actions** in `src/actions/`, poi `revalidatePath`/`revalidateTag` per aggiornare la UI. Route handler in `app/api/` solo se serve un endpoint HTTP vero.
- Ogni pagina/route che tocca il DB gira sul **runtime Node.js** (default). Mai `export const runtime = "edge"`: `node:sqlite` non esiste su Edge.
- Nei Client Components usare le API di React 19:
  - `useActionState` e `<form action={serverAction}>` per i form
  - `useOptimistic` per aggiornamenti ottimistici (es. cambio stato "visto")
  - `useFormStatus` per lo stato di invio
  - `ref` come prop normale: **non** usare `forwardRef`
  - `<Context>` direttamente come provider (non `<Context.Provider>`)
- Metadati pagina con l'export `metadata` / `generateMetadata` di Next.
- Non aggiungere `useMemo`/`useCallback` preventivamente; solo se serve per un problema misurato.
- Validare con Zod ogni input ricevuto da Server Actions e route handler: sono endpoint pubblici.

## SQLite (`node:sqlite`) — persistenza

- Il codice DB vive solo in `src/lib/db/` e inizia con `import "server-only"`: non deve mai finire nel bundle client.
- Percorso DB da variabile d'ambiente `DATABASE_PATH` (default `./data/anime-watch.db`). Creare la cartella se manca.
- Connessione singleton salvata su `globalThis`, per non aprirne una nuova a ogni hot reload in `next dev`:
  ```ts
  import "server-only";
  import { DatabaseSync } from "node:sqlite";

  const g = globalThis as unknown as { db?: DatabaseSync };
  export const db = g.db ??= open();
  ```
- All'apertura impostare:
  ```sql
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  ```
- **Sempre prepared statement con parametri** (`db.prepare(sql).get(...)` / `.all(...)` / `.run(...)`). Mai concatenare input utente nelle query.
- `node:sqlite` non ha un helper per le transazioni: usare un wrapper in `lib/db/index.ts` che esegue `BEGIN` / `COMMIT` e fa `ROLLBACK` in caso di errore. Le operazioni multiple correlate passano sempre da lì.
- Le API sono **sincrone**: tenere le query brevi e indicizzate. Niente scansioni pesanti durante una richiesta.
- Schema modificato **solo tramite migrazioni** in `lib/db/migrations/`, numerate e mai modificate dopo il commit. Versione corrente tracciata con `PRAGMA user_version`.
- Convenzioni schema: tabelle al plurale snake_case, PK `id INTEGER PRIMARY KEY`, timestamp `created_at`/`updated_at` come testo ISO 8601 (`datetime('now')`), vincoli `CHECK` per enum (es. `status IN ('watching','completed','plan_to_watch','dropped')`).
- File `data/*.db`, `*.db-wal`, `*.db-shm` in `.gitignore`.
- Nei test usare un DB in memoria (`new DatabaseSync(":memory:")`) con le migrazioni applicate.
- Deploy: serve un filesystem persistente (VPS, container con volume). Piattaforme serverless tipo Vercel non vanno bene per SQLite su file.

## UI / UX

- Per **qualsiasi** lavoro di interfaccia (pagine, componenti, layout, stili, colori, tipografia, accessibilità, responsive, revisione o fix della UI) usare **sempre** la skill `ui-ux-pro-max` (plugin `ui-ux-pro-max@ui-ux-pro-max-skill`, abilitato in `.claude/settings.local.json`).
- Invocarla **prima** di scrivere o modificare codice UI e seguirne le indicazioni, adattandole allo stack del progetto (Next.js App Router + React 19, Server Components di default).

## shadcn/ui

- Aggiungere componenti con `pnpm dlx shadcn@latest add <nome>`; usarli al posto di markup/stili custom quando esiste un equivalente.
- Tema: cookie `theme` + `<html data-theme>` letti lato server (niente `next-themes`); la variante `dark:` di Tailwind copre sia `data-theme="dark"` sia la preferenza OS. Context in `components/ThemeProvider.tsx`.
- Colori solo tramite token semantici (`bg-primary`, `text-muted-foreground`, `text-brand`, `bg-success-soft`, …), mai hex/palette Tailwind nei componenti.
- Funzioni esportate da moduli `"use client"` (es. `*Variants` di cva) non sono chiamabili da Server Components.

## Stile codice

- TypeScript `strict: true`; niente `any` salvo motivazione in commento.
- ESM.
- Nomi file: componenti in `PascalCase.tsx`, resto in `kebab-case.ts`.
