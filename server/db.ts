import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export function openDb(path: string) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  db.exec(readFileSync(new URL("schema.sql", import.meta.url), "utf8"));
  return db;
}
export type Db = DatabaseSync;

export function tx<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
}
