export const WEIGHTS: Record<number, number> = { 1: 18, 2: 18, 3: 12, 4: 26, 5: 26 };
export const DOMAINS: Record<number, string> = {
  1: "Information Systems Auditing Process", 2: "Governance and Management of IT", 3: "Information Systems Acquisition, Development and Implementation",
  4: "Information Systems Operations and Business Resilience", 5: "Protection of Information Assets" };
export const PASS = 450, ASSUMED_PASS_RAW = 70;

/** Estimate only: ISACA does not publish its conversion. Assumes 70% correct equals the 450 pass line, straight lines on both sides. */
export const scaled = (pct: number) => Math.round(pct <= ASSUMED_PASS_RAW ? 200 + (250 * pct) / ASSUMED_PASS_RAW : 450 + (350 * (pct - ASSUMED_PASS_RAW)) / (100 - ASSUMED_PASS_RAW));

export type Row = { domain: number; section: string; topic: string; weight: number; page_start: number; page_end: number; is_correct: number | null; seconds: number; confidence: number | null };
const pct = (c: number, n: number) => (n ? Math.round((1000 * c) / n) / 10 : 0);

export function group<K extends string | number>(rows: Row[], key: (r: Row) => K) {
  const m = new Map<K, Row[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m].map(([k, rs]) => { const correct = rs.filter(r => r.is_correct).length;
    return { key: k, n: rs.length, correct, pct: pct(correct, rs.length), avgSeconds: Math.round(rs.reduce((s, r) => s + r.seconds, 0) / rs.length), first: rs[0]! }; });
}

export function weakTopics(rows: Row[]) {
  return group(rows, r => r.section).filter(g => g.correct < g.n)
    .map(g => ({ section: g.key, topic: g.first.topic, domain: g.first.domain, pages: `${g.first.page_start}-${g.first.page_end}`, weight: g.first.weight, n: g.n, pct: g.pct, priority: Math.round(g.first.weight * (100 - g.pct)) / 100 }))
    .sort((a, b) => b.priority - a.priority || a.pct - b.pct);
}

export function summarize(rows: Row[]) {
  const correct = rows.filter(r => r.is_correct).length, raw = pct(correct, rows.length);
  return {
    n: rows.length, correct, pct: raw, scaled: scaled(raw), passed: scaled(raw) >= PASS, seconds: rows.reduce((s, r) => s + r.seconds, 0),
    domains: group(rows, r => r.domain).sort((a, b) => a.key - b.key).map(({ first, ...g }) => ({ ...g, name: DOMAINS[g.key]!, target: WEIGHTS[g.key]!, share: pct(g.n, rows.length) })),
    sections: group(rows, r => r.section).map(({ first, ...g }) => ({ ...g, topic: first.topic, domain: first.domain })),
    weak: weakTopics(rows),
    confidence: [1, 2, 3].map(c => { const r = rows.filter(x => x.confidence === c); return { level: c, n: r.length, pct: pct(r.filter(x => x.is_correct).length, r.length) }; }),
  };
}

/** Weeks 1 to 3 take the weak topics in priority order; week 4 revisits the top three and moves to Mock 2. */
export function studyPlan(weak: ReturnType<typeof weakTopics>) {
  const per = Math.max(1, Math.ceil(weak.length / 3));
  return [0, 1, 2].map(i => ({ week: i + 1, goal: "Read the pages, then practise each topic in the domain bank", topics: weak.slice(i * per, (i + 1) * per) }))
    .concat({ week: 4, goal: "Revisit your three highest-priority topics, clear Review Mode, then take Mock 2", topics: weak.slice(0, 3) });
}

/** Ready when the two most recent mocks (first tries only) both reach 75%. */
export function readiness(mocks: { pct: number }[]) {
  const last = mocks.slice(-2);
  return last.length === 2 && last.every(m => m.pct >= 75) ? "ready" : last.length && last.at(-1)!.pct >= 75 ? "close" : "not yet";
}
