import express, { type NextFunction, type Request, type Response } from "express";
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { tx, type Db } from "./db.ts";
import { attemptCsv, attemptPdf } from "./export.ts";
import { readiness, studyPlan, summarize, weakTopics, WEIGHTS, type Row } from "./scoring.ts";
import { DIFFICULTIES, KEYS, questionErrors, stemKey } from "./validate.ts";

const MIN = 60_000, WEEK = 7 * 24 * 60 * MIN, GRACE = 5_000;
const MINUTES: Record<string, number | null> = { MOCK1: null, MOCK2: 240, MOCK3: 240, MOCK4: 240, MOCK5: 240, PRACTICE: null, SPRINT: 30 };
const SPRINT_MIX: Record<number, number> = { 1: 5, 2: 4, 3: 3, 4: 7, 5: 6 }; // 25 questions, close to the exam weights
const WEAK_BELOW = 70, PRACTICE_TARGET = 30; // locked sequence: bank questions to answer in each weak domain
const hash = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const COST = { N: 2 ** 16, r: 8, p: 1, maxmem: 2 ** 27 };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
class Fail extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const makeHash = async (pw: string) => { const s = randomBytes(16); return `${s.toString("hex")}:${(await hash(pw, s, 32, COST)).toString("hex")}`; };
const DUMMY = await makeHash(randomBytes(16).toString("hex"));
const checkHash = async (pw: string, stored: string) => { const [s, h] = stored.split(":"); return timingSafeEqual(await hash(pw, Buffer.from(s!, "hex"), 32, COST), Buffer.from(h!, "hex")); };

export function createApp(db: Db, { secureCookies = false, openSignup = true, now = Date.now } = {}) {
  const app = express(), api = express.Router();
  app.disable("x-powered-by");
  app.use((_q, r, next) => { r.set({ "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" }); next(); });
  app.use("/api", (_q, r, next) => { r.set("Cache-Control", "no-store"); next(); }, express.json({ limit: "100kb" }), api);

  const get = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any, all = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as any[], run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  const int = (v: unknown, lo: number, hi: number, name: string) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Fail(400, `${name} is not valid`); return n; };

  // ---------- accounts ----------
  const tries = new Map<string, { n: number; until: number }>(); // shortcut: login limits live in memory, move to the database if you run several servers
  const limit = (key: string) => { const t = now(), e = tries.get(key); if (e && e.until > t) { if (e.n >= 10) throw new Fail(429, "Too many attempts. Try again in 15 minutes."); e.n++; }
    else { if (tries.size > 10_000) tries.clear(); tries.set(key, { n: 1, until: t + 15 * MIN }); } };
  const cookie = (r: Response, token: string, maxAge: number) => r.cookie("sid", token, { httpOnly: true, sameSite: "strict", secure: secureCookies, maxAge, path: "/" });
  const signIn = (r: Response, userId: number) => { const token = randomBytes(32).toString("base64url"); run("DELETE FROM sessions WHERE expires_at < ?", now()); run("INSERT INTO sessions VALUES (?,?,?)", sha(token), userId, now() + WEEK); cookie(r, token, WEEK); };
  const creds = (b: any) => { const email = String(b?.email ?? "").trim().toLowerCase(), password = String(b?.password ?? "");
    if (!/^[^\s@]{1,64}@[^\s@]{1,180}$/.test(email)) throw new Fail(400, "Enter a valid email address."); if (password.length < 10 || password.length > 200) throw new Fail(400, "The password must have 10 to 200 characters."); return { email, password }; };
  const pub = (u: any) => ({ email: u.email, isAdmin: !!u.is_admin, lockedSequence: !!u.locked_sequence });

  // Only JSON bodies are accepted for changes; with SameSite=Strict this blocks cross-site requests.
  api.use((q, _r, next) => { if (q.method !== "GET" && !q.is("json")) throw new Fail(415, "Send JSON."); next(); });
  api.post("/register", async (q, r) => {
    limit("ip:" + q.ip); const { email, password } = creds(q.body), first = !get("SELECT 1 FROM users");
    if (!first && !openSignup) throw new Fail(403, "Sign-up is closed.");
    const pw = await makeHash(password);
    if (get("SELECT 1 FROM users WHERE email=?", email)) throw new Fail(409, "This email already has an account.");
    const isAdmin = get("SELECT 1 FROM users") ? 0 : 1; // the first account manages the questions
    signIn(r, Number(run("INSERT INTO users (email,password,is_admin,created_at) VALUES (?,?,?,?)", email, pw, isAdmin, now()).lastInsertRowid));
    r.status(201).json(pub(get("SELECT * FROM users WHERE email=?", email)));
  });
  api.post("/login", async (q, r) => {
    const { email, password } = creds(q.body); limit("ip:" + q.ip); limit("em:" + email);
    const u = get("SELECT * FROM users WHERE email=?", email), ok = await checkHash(password, u?.password ?? DUMMY);
    if (!u || !ok) throw new Fail(401, "Email or password is wrong.");
    tries.delete("em:" + email); tries.delete("ip:" + q.ip); signIn(r, u.id); r.json(pub(u));
  });
  api.use((q, r, next) => {
    const token = /(?:^|;\s*)sid=([\w-]+)/.exec(q.headers.cookie ?? "")?.[1];
    const u = token && get("SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?", sha(token), now());
    if (!u) throw new Fail(401, "Please sign in."); r.locals.user = u; next();
  });
  api.post("/logout", (_q, r) => { run("DELETE FROM sessions WHERE token_hash=?", r.locals.user.token_hash); cookie(r, "", 0); r.json({}); });
  api.get("/me", (_q, r) => void r.json(pub(r.locals.user)));
  api.patch("/me", (q, r) => { if (typeof q.body?.lockedSequence !== "boolean") throw new Fail(400, "lockedSequence must be true or false");
    run("UPDATE users SET locked_sequence=? WHERE id=?", q.body.lockedSequence ? 1 : 0, r.locals.user.id); r.json(pub(get("SELECT * FROM users WHERE id=?", r.locals.user.id))); });

  // ---------- attempts ----------
  const ROWS = `SELECT a.*, q.domain, q.section, q.stem, q.options, q.correct, q.rationale_correct, q.rationale_wrong, q.book_reference, q.difficulty, s.topic, s.weight, s.page_start, s.page_end
    FROM answers a JOIN questions q ON q.id=a.question_id JOIN sections s ON s.section=q.section`;
  const rowsOf = (id: number) => all(`${ROWS} WHERE a.attempt_id=? ORDER BY a.position`, id) as (Row & Record<string, any>)[];
  const finish = (a: any, at = now()) => tx(db, () => {
    if (!run("UPDATE attempts SET submitted_at=? WHERE id=? AND submitted_at IS NULL", a.deadline ? Math.min(at, a.deadline) : at, a.id).changes) return;
    if (a.mode === "PRACTICE") run("DELETE FROM answers WHERE attempt_id=? AND choice IS NULL", a.id); // stopping practice early is not a wrong answer
    run("UPDATE answers SET is_correct = COALESCE(choice = (SELECT correct FROM questions WHERE id=question_id), 0) WHERE attempt_id=? AND is_correct IS NULL", a.id);
  });
  const sweep = (userId: number) => { for (const a of all("SELECT * FROM attempts WHERE user_id=? AND submitted_at IS NULL AND deadline < ?", userId, now() - GRACE)) finish(a); };
  const attempt = (q: Request, r: Response) => { sweep(r.locals.user.id); const a = get("SELECT * FROM attempts WHERE id=? AND user_id=?", int(q.params.id, 1, 1e12, "id"), r.locals.user.id); if (!a) throw new Fail(404, "Attempt not found."); return a; };
  const done = (q: Request, r: Response) => { const a = attempt(q, r); if (!a.submitted_at) throw new Fail(409, "This attempt is not finished."); return a; };
  const options = (x: any) => { const o = JSON.parse(x.options); return [...x.option_order].map((k: string) => ({ key: k, text: o[k] })); };
  const solution = (x: any) => ({ correct: x.correct, rationaleCorrect: x.rationale_correct, rationaleWrong: JSON.parse(x.rationale_wrong), reference: x.book_reference });
  const lockState = (u: any) => {
    const m1 = get("SELECT * FROM attempts WHERE user_id=? AND mode='MOCK1' AND submitted_at IS NOT NULL ORDER BY id LIMIT 1", u.id);
    const weak = m1 ? summarize(rowsOf(m1.id)).domains.filter(d => d.pct < WEAK_BELOW).map(d => ({ domain: d.key, target: PRACTICE_TARGET,
      done: get("SELECT count(DISTINCT a.question_id) n FROM answers a JOIN attempts t ON t.id=a.attempt_id JOIN questions q ON q.id=a.question_id WHERE t.user_id=? AND q.location='DOMAIN_BANK' AND q.domain=? AND a.choice IS NOT NULL", u.id, d.key).n })) : [];
    return { mock1Done: !!m1, weak, locked: !!u.locked_sequence && (!m1 || weak.some(w => w.done < w.target)) };
  };

  api.get("/catalog", (_q, r) => {
    const u = r.locals.user; sweep(u.id);
    r.json({ lock: lockState(u), products: Object.fromEntries(all("SELECT location, count(*) n FROM questions WHERE status='approved' GROUP BY 1").map(x => [x.location, x.n])),
      open: Object.fromEntries(all("SELECT mode, id FROM attempts WHERE user_id=? AND submitted_at IS NULL", u.id).map(x => [x.mode, x.id])),
      sections: all(`SELECT s.*, (SELECT count(*) FROM questions q WHERE q.section=s.section AND q.location='DOMAIN_BANK' AND q.status='approved') bank FROM sections s ORDER BY domain, CAST(substr(section,3) AS INTEGER)`),
      minutes: MINUTES });
  });

  api.post("/attempts", (q, r) => {
    const u = r.locals.user, b = q.body ?? {}, mode = String(b.mode); if (!(mode in MINUTES)) throw new Fail(400, "Unknown mode.");
    sweep(u.id);
    const open = get("SELECT id FROM attempts WHERE user_id=? AND mode=? AND submitted_at IS NULL", u.id, mode); if (open) return void r.json({ id: open.id, resumed: true });
    if (/^MOCK[2-5]$/.test(mode) && lockState(u).locked) throw new Fail(403, "Locked: finish Mock 1 and the practice target for your weak domains first.");
    // Practice and sprint read the domain bank only. Questions not seen, or seen longest ago, come first.
    const bank = (where: string, p: any[], n: number) => all(`SELECT q.* FROM questions q WHERE q.location='DOMAIN_BANK' AND q.status='approved' AND ${where}
      ORDER BY COALESCE((SELECT max(a.attempt_id) FROM answers a JOIN attempts t ON t.id=a.attempt_id WHERE t.user_id=? AND a.question_id=q.id), 0), random() LIMIT ?`, ...p, u.id, n);
    let qs: any[];
    if (mode.startsWith("MOCK")) qs = shuffle(all("SELECT * FROM questions WHERE location=? AND status='approved'", mode));
    else if (mode === "SPRINT") qs = shuffle(Object.entries(SPRINT_MIX).flatMap(([d, n]) => bank("q.domain=?", [Number(d)], n)));
    else {
      const w = ["1=1"], p: any[] = [];
      if (b.domain != null) { w.push("q.domain=?"); p.push(int(b.domain, 1, 5, "domain")); }
      if (b.section != null) { w.push("q.section=?"); p.push(String(b.section)); }
      if (b.difficulty != null) { if (!DIFFICULTIES.includes(b.difficulty)) throw new Fail(400, "difficulty is not valid"); w.push("q.difficulty=?"); p.push(b.difficulty); }
      qs = shuffle(bank(w.join(" AND "), p, int(b.count ?? 10, 1, 50, "count")));
    }
    if (!qs.length) throw new Fail(404, "No questions match this choice.");
    const id = tx(db, () => {
      const t = now(), m = MINUTES[mode], a = Number(run("INSERT INTO attempts (user_id,mode,started_at,deadline) VALUES (?,?,?,?)", u.id, mode, t, m ? t + m * MIN : null).lastInsertRowid);
      const ins = db.prepare("INSERT INTO answers (attempt_id,position,question_id,option_order) VALUES (?,?,?,?)");
      qs.forEach((x, i) => ins.run(a, i, x.id, (x.fixed_order ? [...KEYS] : shuffle([...KEYS])).join("")));
      return a;
    });
    r.status(201).json({ id, resumed: false });
  });

  api.get("/attempts", (_q, r) => { sweep(r.locals.user.id); r.json(all(`SELECT t.id, t.mode, t.started_at, t.submitted_at, count(a.question_id) n, sum(a.is_correct) correct FROM attempts t LEFT JOIN answers a ON a.attempt_id=t.id
    WHERE t.user_id=? AND t.submitted_at IS NOT NULL GROUP BY t.id HAVING n > 0 ORDER BY t.id DESC LIMIT 200`, r.locals.user.id)); });

  api.get("/attempts/:id", (q, r) => {
    const a = attempt(q, r);
    r.json({ id: a.id, mode: a.mode, startedAt: a.started_at, position: a.position, submitted: !!a.submitted_at, remainingMs: a.deadline ? Math.max(0, a.deadline - now()) : null,
      questions: rowsOf(a.id).map(x => ({ id: x.question_id, stem: x.stem, options: options(x), choice: x.choice, flagged: !!x.flagged, confidence: x.confidence, seconds: x.seconds,
        ...(a.submitted_at || (a.mode === "PRACTICE" && x.choice) ? { solution: solution(x), topic: `${x.section} ${x.topic}` } : {}) })) });
  });

  api.put("/attempts/:id/answers/:qid", (q, r) => {
    const a = attempt(q, r), b = q.body ?? {}; if (a.submitted_at) throw new Fail(409, "This attempt has ended.");
    const x = get(`${ROWS} WHERE a.attempt_id=? AND a.question_id=?`, a.id, String(q.params.qid)); if (!x) throw new Fail(404, "Question not in this attempt.");
    const choice = b.choice === undefined ? x.choice : b.choice, fixed = a.mode === "PRACTICE" && x.choice;
    if (choice !== null && !KEYS.includes(choice)) throw new Fail(400, "choice must be A, B, C or D");
    if (fixed && choice !== x.choice) throw new Fail(409, "This question was already answered.");
    const conf = b.confidence === undefined ? x.confidence : b.confidence === null ? null : int(b.confidence, 1, 3, "confidence"), secs = int(b.seconds ?? 0, 0, 86400, "seconds");
    // Time can never exceed the real time since the attempt started.
    const total = Math.min(x.seconds + secs, Math.ceil((now() - a.started_at) / 1000));
    run("UPDATE answers SET choice=?, flagged=?, confidence=?, seconds=? WHERE attempt_id=? AND question_id=?", choice, (b.flagged === undefined ? x.flagged : b.flagged) ? 1 : 0, conf, total, a.id, x.question_id);
    if (b.position !== undefined) run("UPDATE attempts SET position=? WHERE id=?", int(b.position, 0, 149, "position"), a.id);
    r.json(a.mode === "PRACTICE" && choice ? { solution: solution(x), topic: `${x.section} ${x.topic}` } : {});
  });
  api.post("/attempts/:id/submit", (q, r) => { const a = attempt(q, r); if (!a.submitted_at) finish(a); r.json({ id: a.id }); });

  const reportOf = (a: any) => { const rows = rowsOf(a.id), s = summarize(rows); return { id: a.id, mode: a.mode, startedAt: a.started_at, submittedAt: a.submitted_at, ...s, plan: a.mode === "MOCK1" ? studyPlan(s.weak) : null }; };
  api.get("/attempts/:id/report", (q, r) => void r.json(reportOf(done(q, r))));
  api.get("/attempts/:id/export.csv", (q, r) => { const a = done(q, r); r.attachment(`${a.mode.toLowerCase()}-${a.id}.csv`).type("text/csv").send(attemptCsv(rowsOf(a.id))); });
  api.get("/attempts/:id/export.pdf", (q, r) => { const a = done(q, r); r.attachment(`${a.mode.toLowerCase()}-${a.id}.pdf`).type("application/pdf"); attemptPdf(reportOf(a), r); });

  // ---------- review, dashboard, reports ----------
  // Latest finished answer per question; "incorrect" clears once the question is answered correctly later.
  api.get("/review", (q, r) => {
    const kind = q.query.kind === "flagged" ? "a.flagged=1" : "a.is_correct=0", d = q.query.domain ? int(q.query.domain, 1, 5, "domain") : null; sweep(r.locals.user.id);
    r.json(all(`${ROWS} JOIN attempts t ON t.id=a.attempt_id WHERE t.user_id=? AND t.submitted_at IS NOT NULL AND ${kind} AND (? IS NULL OR q.domain=?)
      AND a.attempt_id=(SELECT max(b.attempt_id) FROM answers b JOIN attempts s ON s.id=b.attempt_id WHERE s.user_id=t.user_id AND s.submitted_at IS NOT NULL AND b.question_id=a.question_id)
      ORDER BY q.domain, q.section, q.id`, r.locals.user.id, d, d).map(x => ({ id: x.question_id, stem: x.stem, options: options(x), choice: x.choice, topic: `${x.section} ${x.topic}`, domain: x.domain, solution: solution(x) })));
  });
  api.get("/dashboard", (_q, r) => {
    const id = r.locals.user.id; sweep(id);
    const mocks = all("SELECT * FROM attempts WHERE user_id=? AND mode LIKE 'MOCK%' AND submitted_at IS NOT NULL ORDER BY id", id).map(a => ({ a, s: summarize(rowsOf(a.id)) }));
    const first = mocks.filter((m, i) => mocks.findIndex(x => x.a.mode === m.a.mode) === i);
    const rows = all(`${ROWS} JOIN attempts t ON t.id=a.attempt_id WHERE t.user_id=? AND t.submitted_at IS NOT NULL`, id) as Row[], s = summarize(rows);
    r.json({ trend: mocks.map(({ a, s }) => ({ id: a.id, mode: a.mode, at: a.submitted_at, pct: s.pct, scaled: s.scaled, retake: !first.some(f => f.a.id === a.id), domains: s.domains.map(d => ({ domain: d.key, pct: d.pct })) })),
      practice: summarize(all(`${ROWS} JOIN attempts t ON t.id=a.attempt_id WHERE t.user_id=? AND t.submitted_at IS NOT NULL AND q.location='DOMAIN_BANK'`, id) as Row[]).domains,
      weak: weakTopics(rows).slice(0, 10), confidence: s.confidence, answered: rows.length, domains: s.domains, readiness: readiness(first.map(f => f.s)), weights: WEIGHTS });
  });
  api.post("/reports", (q, r) => {
    const note = String(q.body?.note ?? "").trim(), id = String(q.body?.questionId ?? ""); if (!note || note.length > 2000) throw new Fail(400, "Write a note of up to 2000 characters.");
    if (!get("SELECT 1 FROM answers a JOIN attempts t ON t.id=a.attempt_id WHERE t.user_id=? AND a.question_id=?", r.locals.user.id, id)) throw new Fail(404, "Question not found.");
    run("INSERT INTO reports (question_id,user_id,note,created_at) VALUES (?,?,?,?)", id, r.locals.user.id, note, now()); r.status(201).json({});
  });

  // ---------- admin ----------
  const admin = express.Router(); api.use("/admin", (_q, r, next) => { if (!r.locals.user.is_admin) throw new Fail(403, "Admins only."); next(); }, admin);
  const full = (x: any) => ({ ...x, options: JSON.parse(x.options), rationale_wrong: JSON.parse(x.rationale_wrong), tags: JSON.parse(x.tags), fixed_order: !!x.fixed_order });
  admin.get("/questions", (q, r) => {
    const w = ["1=1"], p: any[] = [], s = q.query;
    if (s.location) { w.push("q.location=?"); p.push(String(s.location)); } if (s.status) { w.push("q.status=?"); p.push(String(s.status)); } if (s.domain) { w.push("q.domain=?"); p.push(int(s.domain, 1, 5, "domain")); }
    if (s.search) { w.push("(q.id = ? COLLATE NOCASE OR instr(lower(q.stem), lower(?)) OR instr(lower(q.concept), lower(?)))"); p.push(String(s.search), String(s.search), String(s.search)); }
    const from = `FROM questions q LEFT JOIN (SELECT a.question_id, count(*) n, 100.0*sum(a.is_correct)/count(*) pct, avg(a.seconds) secs FROM answers a WHERE a.is_correct IS NOT NULL GROUP BY 1) st ON st.question_id=q.id WHERE ${w.join(" AND ")}`;
    // "Everyone" or "no one" needs at least three answers to mean anything.
    const flag = "CASE WHEN st.n>=3 AND st.pct=100 THEN 'all correct' WHEN st.n>=3 AND st.pct=0 THEN 'none correct' END", only = s.flagged === "1" ? ` AND ${flag} IS NOT NULL` : "";
    r.json({ total: get(`SELECT count(*) n ${from}${only}`, ...p).n, items: all(`SELECT q.*, COALESCE(st.n,0) n, round(st.pct,1) pct, round(st.secs) secs, ${flag} flag ${from}${only} ORDER BY q.location, q.id LIMIT 25 OFFSET ?`, ...p, 25 * int(s.page ?? 0, 0, 10000, "page")).map(full) });
  });
  admin.put("/questions/:id", (q, r) => {
    const old = get("SELECT * FROM questions WHERE id=?", String(q.params.id)); if (!old) throw new Fail(404, "Question not found.");
    const b = q.body ?? {}, x: any = { ...full(old) };
    for (const k of ["stem", "options", "correct", "rationale_correct", "rationale_wrong", "book_reference", "difficulty", "status", "fixed_order"]) if (k in b) x[k] = b[k];
    const errs = questionErrors(x); if (errs.length) throw new Fail(400, errs.join("; "));
    if (get("SELECT 1 FROM questions WHERE stem_key=? AND id<>?", stemKey(x.stem), x.id)) throw new Fail(409, "Another question already has this stem.");
    run("UPDATE questions SET stem=?,stem_key=?,options=?,correct=?,rationale_correct=?,rationale_wrong=?,book_reference=?,difficulty=?,status=?,fixed_order=? WHERE id=?", x.stem, stemKey(x.stem), JSON.stringify(x.options), x.correct,
      x.rationale_correct, JSON.stringify(x.rationale_wrong), x.book_reference, x.difficulty, x.status, x.fixed_order ? 1 : 0, x.id);
    r.json(full(get("SELECT * FROM questions WHERE id=?", x.id)));
  });
  admin.get("/reports", (_q, r) => void r.json(all("SELECT r.*, q.stem, u.email FROM reports r JOIN questions q ON q.id=r.question_id JOIN users u ON u.id=r.user_id ORDER BY r.resolved_at IS NOT NULL, r.id DESC LIMIT 200")));
  admin.post("/reports/:id/resolve", (q, r) => { run("UPDATE reports SET resolved_at=? WHERE id=?", now(), int(q.params.id, 1, 1e12, "id")); r.json({}); });

  api.use(() => { throw new Fail(404, "Not found."); });
  const dist = fileURLToPath(new URL("../web/dist", import.meta.url));
  if (existsSync(dist)) app.use(express.static(dist));
  app.use((e: any, _q: Request, r: Response, _n: NextFunction) => {
    const status = e.status >= 400 && e.status < 500 ? e.status : 500; if (status === 500) console.error(e);
    r.status(status).json({ error: status === 500 ? "Something went wrong." : e.message });
  });
  return app;
}
