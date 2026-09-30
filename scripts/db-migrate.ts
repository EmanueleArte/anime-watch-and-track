// Run with `pnpm db:migrate`. Opening the connection applies pending migrations.
import { db } from "../src/lib/db/index.ts";

const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
console.log(`Database at schema version ${row.user_version}`);
db.close();
