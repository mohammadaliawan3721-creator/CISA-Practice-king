import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openDb } from "../server/db.ts";
import { importPool } from "../server/import.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
test("the sample imports cleanly", () => {
  assert.equal(importPool(openDb(":memory:"), read("sample20.json"), read("sections.json"))[0]!.n, 20);
});
// The full pool is private, so a public copy of this repository does not have it.
test("the real pool imports cleanly with the planned counts", { skip: !existsSync(new URL("../data/pool.json", import.meta.url)) }, () => {
  const db = openDb(":memory:"), counts = importPool(db, read("pool.json"), read("sections.json"));
  assert.deepEqual(Object.fromEntries(counts.map(c => [c.location, c.n])), { DOMAIN_BANK: 1000, MOCK1: 60, MOCK2: 150, MOCK3: 150, MOCK4: 150, MOCK5: 150 });
  const per = (l: string) => db.prepare("SELECT count(*) n FROM questions WHERE location=? GROUP BY domain ORDER BY domain").all(l).map((r: any) => r.n);
  assert.deepEqual(per("MOCK1"), [11, 11, 7, 16, 15]); assert.deepEqual(per("DOMAIN_BANK"), [200, 200, 200, 200, 200]);
  for (const m of ["MOCK2", "MOCK3", "MOCK4", "MOCK5"]) assert.deepEqual(per(m), [27, 27, 18, 39, 39]);
});
