import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

const MIGRATIONS_DIR = path.join(process.cwd(), "src", "lib", "db", "migrations");
const FILE_PATTERN = /^(\d+)_[\w-]+\.sql$/;

type Migration = { version: number; file: string };

function listMigrations(): Migration[] {
  return readdirSync(MIGRATIONS_DIR)
    .map((file) => {
      const match = FILE_PATTERN.exec(file);
      return match ? { version: Number(match[1]), file } : null;
    })
    .filter((m): m is Migration => m !== null)
    .sort((a, b) => a.version - b.version);
}

function currentVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

/** Applies pending migrations in order, each one in its own transaction. Returns the final version. */
export function migrate(db: DatabaseSync): number {
  let version = currentVersion(db);
  for (const migration of listMigrations()) {
    if (migration.version <= version) continue;
    const sql = readFileSync(path.join(MIGRATIONS_DIR, migration.file), "utf8");
    db.exec("BEGIN IMMEDIATE");
    try {
      // Another process may have applied it while we waited for the lock.
      if (currentVersion(db) >= migration.version) {
        db.exec("COMMIT");
        version = currentVersion(db);
        continue;
      }
      db.exec(sql);
      // PRAGMA does not accept bound parameters; version is a parsed integer, not user input.
      db.exec(`PRAGMA user_version = ${migration.version}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw new Error(`Migration ${migration.file} failed`, { cause: error });
    }
    version = migration.version;
  }
  return version;
}
