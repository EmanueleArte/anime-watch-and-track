import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "./migrate.ts";

const DEFAULT_PATH = "./data/anime-watch.db";

function open(): DatabaseSync {
  const file = process.env.DATABASE_PATH || DEFAULT_PATH;
  if (file !== ":memory:") {
    // Runtime path from env: keep it out of output file tracing.
    mkdirSync(path.dirname(path.resolve(/*turbopackIgnore: true*/ file)), { recursive: true });
  }
  const database = new DatabaseSync(file);
  // busy_timeout first: several processes (e.g. build workers) may open the file at once.
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);
  migrate(database);
  return database;
}

const g = globalThis as unknown as { db?: DatabaseSync };
export const db = (g.db ??= open());

/** Runs `fn` inside BEGIN/COMMIT, rolling back if it throws. */
export function transaction<T>(fn: () => T): T {
  // IMMEDIATE takes the write lock up front, so busy_timeout applies instead of failing on upgrade.
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
