import "server-only";
import type { StreamEngine, StreamSite } from "@/types/anime";
import { db, transaction } from "../index.ts";

type Row = Omit<StreamSite, "enabled"> & { enabled: number };
const COLUMNS = "id, name, engine, url, enabled";

const toSite = (row: Row): StreamSite => ({ ...row, enabled: row.enabled === 1 });

/** Every site, in the order they are tried. */
export function listSites(): StreamSite[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM stream_sites ORDER BY position, id`).all() as unknown as Row[];
  return rows.map(toSite);
}

export function listEnabledSites(): StreamSite[] {
  return listSites().filter((s) => s.enabled);
}

export function getSite(id: number): StreamSite | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM stream_sites WHERE id = ?`).get(id) as Row | undefined;
  return row ? toSite(row) : null;
}

/** Which unique field is already used by another site, if any. */
export function findSiteConflict(name: string, url: string, exceptId = 0): "name" | "url" | null {
  const row = db
    .prepare("SELECT url = ? AS same_url FROM stream_sites WHERE (name = ? OR url = ?) AND id <> ? ORDER BY 1 LIMIT 1")
    .get(url, name, url, exceptId) as { same_url: number } | undefined;
  if (!row) return null;
  return row.same_url ? "url" : "name";
}

/** Adds a site at the end of the list. */
export function insertSite(site: { name: string; engine: StreamEngine; url: string }): number {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO stream_sites (name, engine, url, position)
       VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM stream_sites))`,
    )
    .run(site.name, site.engine, site.url);
  return Number(lastInsertRowid);
}

export function updateSite(id: number, site: { name: string; url: string }): boolean {
  return (
    db
      .prepare("UPDATE stream_sites SET name = ?, url = ?, updated_at = datetime('now') WHERE id = ?")
      .run(site.name, site.url, id).changes > 0
  );
}

export function setSiteEnabled(id: number, enabled: boolean): void {
  db.prepare("UPDATE stream_sites SET enabled = ?, updated_at = datetime('now') WHERE id = ?").run(enabled ? 1 : 0, id);
}

/** Deletes a site together with the anime matches found on it. */
export function deleteSite(id: number): void {
  db.prepare("DELETE FROM stream_sites WHERE id = ?").run(id);
}

function saveOrder(ids: number[]): void {
  const update = db.prepare("UPDATE stream_sites SET position = ? WHERE id = ?");
  ids.forEach((id, i) => update.run(i + 1, id));
}

/** Puts a site first, keeping the order of the others. Call it inside a transaction. */
export function makeSitePrimary(id: number): void {
  const others = listSites().map((s) => s.id).filter((siteId) => siteId !== id);
  saveOrder([id, ...others]);
}

/** Moves a site one place up or down in the order. */
export function moveSite(id: number, direction: "up" | "down"): void {
  transaction(() => {
    const ids = listSites().map((s) => s.id);
    const from = ids.indexOf(id);
    const to = direction === "up" ? from - 1 : from + 1;
    if (from === -1 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    saveOrder(ids);
  });
}
