import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";
import { createApp } from "../server/app.ts";
import { openDb } from "../server/db.ts";
import { importPool } from "../server/import.ts";
import { readiness, scaled, studyPlan, weakTopics } from "../server/scoring.ts";

// A small invented pool: every product, every domain.
const sections = [1, 2, 3, 4, 5].map(d => ({ section: `${d}.1`, domain: d, subdomain: `${d}A`, topic: `Topic ${d}`, page_start: d * 10, page_end: d * 10 + 5, weight: [18, 18, 12, 26, 26][d - 1] }));
let n = 0;
const make = (location: string, domain: number, over = {}) => { n++; return { id: `Q${n}`, location, domain, section: `${domain}.1`, task_statement: "T1: x", concept: "c", concept_angle: "a", difficulty: "recall", stem: `Stem number ${n}?`,
  options: { A: "one", B: "two", C: "three", D: "four" }, correct: "B", rationale_correct: "SECRET", rationale_wrong: { A: "x", C: "x", D: "x" }, book_reference: "p. 1", source_confidence: "IN BOOK", tags: ["t"], ...over }; };
const pool = [...["MOCK1", "MOCK2", "MOCK3"].flatMap(l => [1, 2, 3, 4, 5].map(d => make(l, d))), ...[1, 2, 3, 4, 5].flatMap(d => Array.from({ length: 40 }, () => make("DOMAIN_BANK", d)))];
const db = openDb(":memory:"); importPool(db, pool, sections);
let clock = Date.now(), base = "", server: any;
const who = () => { let sid = ""; return async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(base + path, { method, headers: { cookie: sid, ...(method === "GET" ? {} : { "content-type": "application/json" }), ...headers }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  const c = r.headers.get("set-cookie"); if (c) sid = c.split(";")[0]!; const text = await r.text(); return { s: r.status, text, cookie: c, h: r.headers, get j() { return JSON.parse(text); } }; }; };
const ann = who(), bob = who();
before(async () => { server = createApp(db, { now: () => clock }).listen(0, "127.0.0.1"); await new Promise(f => server.once("listening", f)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  assert.equal((await ann("/register", "POST", { email: "ann@example.test", password: "long enough pw" })).j.isAdmin, true); assert.equal((await bob("/register", "POST", { email: "bob@example.test", password: "long enough pw" })).j.isAdmin, false); });
after(() => { server.close(); server.closeAllConnections(); });
const take = async (u: typeof ann, mode: string, choose: (q: any, i: number) => string | null) => { const { id } = (await u("/attempts", "POST", { mode })).j, a = (await u(`/attempts/${id}`)).j; clock += 60_000;
  for (const [i, q] of a.questions.entries()) { const c = choose(q, i); if (c) assert.equal((await u(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: c, seconds: 5, confidence: 3 })).s, 200); } await u(`/attempts/${id}/submit`, "POST"); return id as number; };

test("import refuses malformed items and duplicates, and then changes nothing", () => {
  const count = () => (db.prepare("SELECT count(*) n FROM questions").get() as any).n, was = count();
  const bad = (x: any[], re: RegExp) => { assert.throws(() => importPool(db, x, sections), re); assert.equal(count(), was); };
  bad([make("MOCK4", 1), make("MOCK4", 1, { id: "Q1" })], /duplicate id/);
  bad([make("MOCK4", 1, { stem: "  STEM number 1 " })], /duplicate stem, same as Q1/);
  bad([make("MOCK4", 1, { stem: "Same" }), make("MOCK5", 2, { stem: "same!" })], /duplicate stem/);
  bad([make("MOCK4", 1, { options: { A: "a", B: "b", C: "c" } })], /options/); bad([make("MOCK4", 1, { correct: "E" })], /correct/); bad([make("MOCK9", 1)], /location/); bad([make("MOCK4", 1, { section: "9.9" })], /section/); bad([], /list/);
});
test("scores, plan and readiness", () => {
  assert.deepEqual([0, 70, 100].map(scaled), [200, 450, 800]);
  assert.equal(readiness([{ pct: 80 }]), "close"); assert.equal(readiness([{ pct: 80 }, { pct: 75 }]), "ready"); assert.equal(readiness([{ pct: 90 }, { pct: 90 }, { pct: 60 }]), "not yet");
  const row = (section: string, weight: number, ok: number) => ({ domain: 1, section, topic: "", weight, page_start: 1, page_end: 2, is_correct: ok, seconds: 1, confidence: null });
  const w = weakTopics([row("1.1", 2, 0), row("1.2", 6, 0), row("1.2", 6, 1), row("1.3", 9, 1)]); assert.deepEqual(w.map(x => [x.section, x.priority]), [["1.2", 3], ["1.1", 2]]);
  assert.deepEqual(studyPlan(w).map(p => p.topics.length), [1, 1, 0, 2]);
});
test("sign-in: cookie flags, wrong password, cross-site form posts, no session", async () => {
  const x = who(), ok = await x("/login", "POST", { email: "bob@example.test", password: "long enough pw" }); assert.match(ok.cookie!, /HttpOnly/i); assert.match(ok.cookie!, /SameSite=Strict/i); assert.doesNotMatch(ok.text, /"password"/);
  assert.equal((await who()("/login", "POST", { email: "bob@example.test", password: "wrong password" })).s, 401); assert.equal((await who()("/catalog")).s, 401);
  assert.equal((await ann("/logout", "POST", {}, { "content-type": "text/plain" })).s, 415);
  assert.doesNotMatch(JSON.stringify(db.prepare("SELECT password FROM users").all()), /long enough/); await x("/logout", "POST"); assert.equal((await x("/me")).s, 401);
});
test("a mock uses only its own questions and hides the key until it is submitted", async () => {
  const { id } = (await ann("/attempts", "POST", { mode: "MOCK2" })).j, r = await ann(`/attempts/${id}`), a = r.j;
  assert.doesNotMatch(r.text, /SECRET|solution|correct/); assert.deepEqual(a.questions.map((q: any) => q.id).sort(), pool.filter(q => q.location === "MOCK2").map(q => q.id).sort());
  assert.equal((await ann("/attempts", "POST", { mode: "MOCK2" })).j.id, id, "starting again resumes");
  clock += 10_000; const q = a.questions[0]; const put = await ann(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "B", flagged: true, seconds: 9999, position: 3 }); assert.equal(put.text, "{}");
  const again = (await ann(`/attempts/${id}`)).j; assert.equal(again.position, 3); assert.equal(again.questions[0].choice, "B"); assert.equal(again.questions[0].flagged, true); assert.ok(again.questions[0].seconds <= 10, "time is capped"); assert.deepEqual(again.questions[0].options, q.options, "option order is stable");
  assert.equal((await ann(`/attempts/${id}/report`)).s, 409); assert.equal((await bob(`/attempts/${id}`)).s, 404); assert.equal((await bob(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "A" })).s, 404);
  assert.equal((await ann(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "E" })).s, 400);
  clock += 239 * 60_000; assert.equal((await ann(`/attempts/${id}`)).j.submitted, false); clock += 60_000;
  assert.equal((await ann(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "A" })).s, 409, "closed at time-out"); const rep = (await ann(`/attempts/${id}/report`)).j; assert.equal(rep.correct, 1); assert.equal(rep.n, 5); assert.ok(rep.submittedAt - rep.startedAt <= 240 * 60_000);
});
test("Mock 1 gives a gap report with a plan; exports work", async () => {
  const id = await take(bob, "MOCK1", (_q, i) => i < 3 ? "B" : i === 3 ? "A" : null), r = (await bob(`/attempts/${id}/report`)).j;
  assert.equal(r.pct, 60); assert.equal(r.weak.length, 2); assert.ok(r.weak[0].priority >= r.weak[1].priority); assert.equal(r.plan.length, 4); assert.match((await bob(`/attempts/${id}`)).text, /SECRET/);
  const csv = await bob(`/attempts/${id}/export.csv`); assert.equal(csv.text.split("\r\n").length, 6); const pdf = await bob(`/attempts/${id}/export.pdf`); assert.ok(pdf.text.startsWith("%PDF-") && pdf.text.trimEnd().endsWith("%%EOF"));
  assert.equal((await ann(`/attempts/${id}/export.csv`)).s, 404);
});
test("practice and sprint serve the domain bank only", async () => {
  const bank = new Set(pool.filter(q => q.location === "DOMAIN_BANK").map(q => q.id)), seen = new Set<string>();
  for (let i = 0; i < 4; i++) { const { id } = (await bob("/attempts", "POST", { mode: "PRACTICE", section: "3.1", count: 10 })).j, a = (await bob(`/attempts/${id}`)).j; assert.equal(a.questions.length, 10);
    for (const q of a.questions) { assert.ok(bank.has(q.id)); assert.ok(!seen.has(q.id), "answered questions come last"); assert.equal(q.solution, undefined); }
    const q = a.questions[0], put = await bob(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "A" }); seen.add(q.id); assert.equal(put.j.solution.correct, "B"); assert.equal((await bob(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "B" })).s, 409);
    await bob(`/attempts/${id}/submit`, "POST"); assert.equal((await bob(`/attempts/${id}/report`)).j.n, 1, "unanswered practice questions do not count"); }
});
test("sprint has 25 bank questions and 30 minutes", async () => { const { id } = (await ann("/attempts", "POST", { mode: "SPRINT" })).j, a = (await ann(`/attempts/${id}`)).j; assert.equal(a.questions.length, 25); assert.equal(a.remainingMs, 30 * 60_000); assert.ok(a.questions.every((q: any) => pool.find(p => p.id === q.id)!.location === "DOMAIN_BANK")); await ann(`/attempts/${id}/submit`, "POST"); });
test("locked sequence opens after Mock 1 and the practice target", async () => {
  const c = who(); await c("/register", "POST", { email: "cy@example.test", password: "long enough pw" }); await c("/me", "PATCH", { lockedSequence: true });
  assert.equal((await c("/attempts", "POST", { mode: "MOCK3" })).s, 403); await take(c, "MOCK1", q => pool.find(p => p.id === q.id)!.domain === 1 ? "A" : "B"); assert.equal((await c("/attempts", "POST", { mode: "MOCK3" })).s, 403);
  const { id } = (await c("/attempts", "POST", { mode: "PRACTICE", domain: 1, count: 30 })).j; for (const q of (await c(`/attempts/${id}`)).j.questions) await c(`/attempts/${id}/answers/${q.id}`, "PUT", { choice: "B" }); assert.equal((await c("/attempts", "POST", { mode: "MOCK3" })).s, 201);
});
test("review follows the latest answer; dashboard adds up", async () => {
  const d = who(); await d("/register", "POST", { email: "di@example.test", password: "long enough pw" }); await take(d, "MOCK3", (_q, i) => i ? "B" : "C"); assert.equal((await d("/review?kind=incorrect")).j.length, 1);
  await take(d, "MOCK3", () => "B"); assert.equal((await d("/review?kind=incorrect")).j.length, 0); const x = (await d("/dashboard")).j; assert.deepEqual(x.trend.map((t: any) => [t.pct, t.retake]), [[80, false], [100, true]]); assert.equal(x.confidence[2].pct, 90); assert.equal(x.readiness, "close", "a retake does not count");
});
test("admin: rights, edits, retiring, statistics", async () => {
  assert.equal((await bob("/admin/questions")).s, 403); const q = pool.find(p => p.location === "MOCK3" && p.domain === 1)!;
  assert.equal((await ann(`/admin/questions/${q.id}`, "PUT", { status: "retired", location: "DOMAIN_BANK" })).s, 200); assert.equal((db.prepare("SELECT location FROM questions WHERE id=?").get(q.id) as any).location, "MOCK3");
  assert.throws(() => db.prepare("UPDATE questions SET location='MOCK1' WHERE id=?").run(q.id), /cannot move/); const { id } = (await ann("/attempts", "POST", { mode: "MOCK3" })).j; assert.equal((await ann(`/attempts/${id}`)).j.questions.length, 4);
  assert.equal((await ann(`/admin/questions/${q.id}`, "PUT", { stem: "stem number 2" })).s, 409); assert.equal((await ann(`/admin/questions/${q.id}`, "PUT", { correct: "C" })).s, 400, "rationales must match the new key");
  assert.equal((await bob("/reports", "POST", { questionId: q.id, note: "x" })).s, 404, "only questions you have seen"); assert.ok((await ann("/admin/questions?location=MOCK3")).j.items[0].n >= 2);
});
test("repeated wrong passwords are slowed down", async () => { const x = who(); let last = 0; for (let i = 0; i < 12; i++) last = (await x("/login", "POST", { email: "ann@example.test", password: "wrong password" })).s; assert.equal(last, 429); });
