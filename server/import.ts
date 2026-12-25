/** Usage: node server/import.ts <pool.json> [sections.json]. All or nothing: any malformed item or duplicate stops the import. */
import { readFileSync } from "node:fs";
import { openDb, tx, type Db } from "./db.ts";
import { questionErrors, stemKey } from "./validate.ts";

export function importPool(db: Db, pool: any, sections: any[]) {
  if (!Array.isArray(pool) || !pool.length) throw new Error("The file must hold a list of questions.");
  const bad: string[] = [], ids = new Set<string>(), stems = new Map<string, string>(), known = new Set(sections.map(s => s.section));
  for (const r of db.prepare("SELECT id, stem_key FROM questions").all() as any[]) { ids.add(r.id); stems.set(r.stem_key, r.id); }
  pool.forEach((q, i) => {
    const name = `item ${i + 1} (${q?.id ?? "no id"})`, errs = questionErrors(q);
    if (errs.length) return void bad.push(`${name}: ${errs.join("; ")}`);
    if (!known.has(q.section)) bad.push(`${name}: unknown section ${q.section}`);
    if (ids.has(q.id)) bad.push(`${name}: duplicate id`);
    const k = stemKey(q.stem);
    if (stems.has(k)) bad.push(`${name}: duplicate stem, same as ${stems.get(k)}`);
    ids.add(q.id); stems.set(k, q.id);
  });
  if (bad.length) throw new Error(`Nothing was imported. ${bad.length} problem(s):\n${bad.slice(0, 50).join("\n")}`);
  tx(db, () => {
    const s = db.prepare("INSERT OR REPLACE INTO sections VALUES (?,?,?,?,?,?,?)"), have = new Set(db.prepare("SELECT section FROM sections").all().map((r: any) => r.section));
    for (const x of sections) if (!have.has(x.section)) s.run(x.section, x.domain, x.subdomain, x.topic, x.page_start, x.page_end, x.weight);
    const q = db.prepare(`INSERT INTO questions (id,location,domain,section,task_statement,concept,concept_angle,difficulty,stem,stem_key,options,correct,rationale_correct,rationale_wrong,book_reference,source_confidence,tags,status,fixed_order)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const x of pool) q.run(x.id, x.location, x.domain, x.section, x.task_statement, x.concept, x.concept_angle, x.difficulty, x.stem, stemKey(x.stem), JSON.stringify(x.options), x.correct,
      x.rationale_correct, JSON.stringify(x.rationale_wrong), x.book_reference, x.source_confidence, JSON.stringify(x.tags), x.status ?? "approved", x.fixed_order ? 1 : 0);
  });
  return db.prepare("SELECT location, count(*) n FROM questions GROUP BY 1 ORDER BY 1").all() as { location: string; n: number }[];
}

if (import.meta.main) {
  const [pool, sections = new URL("../data/sections.json", import.meta.url)] = process.argv.slice(2);
  if (!pool) { console.error("Usage: npm run import -- <pool.json>"); process.exit(2); }
  try {
    console.table(importPool(openDb(process.env.DB_PATH ?? "data/app.db"), JSON.parse(readFileSync(pool, "utf8")), JSON.parse(readFileSync(sections, "utf8"))));
  } catch (e) { console.error((e as Error).message); process.exit(1); }
}
