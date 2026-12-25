export const LOCATIONS = ["MOCK1", "MOCK2", "MOCK3", "MOCK4", "MOCK5", "DOMAIN_BANK"];
export const DIFFICULTIES = ["recall", "application", "analysis"];
export const KEYS = ["A", "B", "C", "D"] as const;
export const stemKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const text = (v: unknown, max = 3000): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Returns every problem found in one question; an empty list means it is valid. */
export function questionErrors(q: any): string[] {
  if (!q || typeof q !== "object") return ["not an object"];
  const e: string[] = [];
  for (const k of ["id", "section", "task_statement", "concept", "concept_angle", "stem", "rationale_correct", "book_reference"]) if (!text(q[k])) e.push(`${k} is missing or empty`);
  if (!LOCATIONS.includes(q.location)) e.push("location is not a known product");
  if (![1, 2, 3, 4, 5].includes(q.domain)) e.push("domain must be 1 to 5");
  else if (text(q.section) && !q.section.startsWith(q.domain + ".")) e.push("section does not belong to the domain");
  if (!DIFFICULTIES.includes(q.difficulty)) e.push("difficulty is invalid");
  if (!["IN BOOK", "NOT IN BOOK"].includes(q.source_confidence)) e.push("source_confidence is invalid");
  if (q.status !== undefined && !["draft", "approved", "retired"].includes(q.status)) e.push("status is invalid");
  if (!Array.isArray(q.tags) || !q.tags.every((t: unknown) => text(t, 100))) e.push("tags must be a list of text");
  const o = q.options ?? {}, w = q.rationale_wrong ?? {};
  if (Object.keys(o).sort().join() !== "A,B,C,D" || !KEYS.every(k => text(o[k], 500))) e.push("options must be A, B, C and D");
  else if (new Set(KEYS.map(k => stemKey(o[k]))).size < 4) e.push("two options are the same");
  if (!KEYS.includes(q.correct)) e.push("correct must be A, B, C or D");
  else if (Object.keys(w).sort().join() !== KEYS.filter(k => k !== q.correct).join() || !Object.values(w).every(v => text(v))) e.push("rationale_wrong must explain the three wrong options");
  return e;
}
