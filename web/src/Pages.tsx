import { useState } from "react";
import { api, Bar, clock, Explained, go, LETTERS, Loading, modeName, Page, ReportButton, startAttempt, useApi, type Option } from "./lib.tsx";

const DOMAIN = ["", "Information Systems Auditing Process", "Governance and Management of IT", "Acquisition, Development and Implementation", "Operations and Business Resilience", "Protection of Information Assets"];
type Me = { email: string; isAdmin: boolean; lockedSequence: boolean };

export function Home({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const { data: c, error, reload } = useApi("/catalog"), [msg, setMsg] = useState("");
  if (!c) return <Loading error={error} />;
  const row = (mode: string, n: number, about: string, locked = false) => <li key={mode} className="flex flex-wrap items-center gap-3 border-t border-stone-200 py-3 first:border-0 dark:border-stone-800">
    <div className="min-w-56 flex-1"><p className="font-medium">{modeName(mode)}</p><p className="muted">{about}</p></div>
    <button className={c.open[mode] ? "btn-main" : "btn"} disabled={!n || locked} onClick={() => startAttempt({ mode }, setMsg)}>{c.open[mode] ? "Resume" : locked ? "Locked" : n ? "Start" : "No questions yet"}</button></li>;
  return <Page title="Exams">
    {msg && <p role="alert" className="bad">{msg}</p>}
    <section className="card"><h2>Mock exams</h2><ul>{row("MOCK1", c.products.MOCK1 ?? 0, `${c.products.MOCK1 ?? 0} questions, no time limit. Gives you a gap report and a four-week plan.`)}
      {[2, 3, 4, 5].map(n => row(`MOCK${n}`, c.products[`MOCK${n}`] ?? 0, `${c.products[`MOCK${n}`] ?? 0} questions in 240 minutes`, c.lock.locked && !c.open[`MOCK${n}`]))}</ul>
      <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={me.lockedSequence} onChange={e => api("/me", "PATCH", { lockedSequence: e.target.checked }).then(m => { setMe(m); reload(); }, x => setMsg(x.message))} />
        <span>Unlock Mocks 2 to 5 only after Mock 1 and 30 practice questions in each domain where I scored below 70%</span></label>
      {me.lockedSequence && c.lock.locked && <p className="muted mt-2">{c.lock.mock1Done ? c.lock.weak.filter((w: any) => w.done < w.target).map((w: any) => `Domain ${w.domain}: ${w.done} of ${w.target}`).join(" · ") : "Finish Mock 1 first."}</p>}</section>
    <section className="card"><h2>Short sessions</h2><ul>{row("SPRINT", c.products.DOMAIN_BANK ?? 0, "25 domain bank questions in 30 minutes, mixed like the exam")}
      <li className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-3 dark:border-stone-800"><div className="min-w-56 flex-1"><p className="font-medium">Domain practice</p><p className="muted">Choose a topic and see the explanation after each answer</p></div>
        <button className={c.open.PRACTICE ? "btn-main" : "btn"} onClick={() => go(c.open.PRACTICE ? `/attempt/${c.open.PRACTICE}` : "/practice")}>{c.open.PRACTICE ? "Resume" : "Choose topic"}</button></li></ul></section>
  </Page>;
}

export function Practice({ params }: { params: URLSearchParams }) {
  const { data: c, error } = useApi("/catalog"), [section, setSection] = useState(params.get("section") ?? ""), [domain, setDomain] = useState(params.get("domain") ?? params.get("section")?.[0] ?? ""), [difficulty, setDifficulty] = useState(""), [count, setCount] = useState("10"), [msg, setMsg] = useState("");
  if (!c) return <Loading error={error} />;
  return <Page title="Domain practice"><p className="muted">These questions come only from the domain bank, never from a mock exam. New questions come first.</p>
    {c.open.PRACTICE && <p className="card">You have an unfinished practice. <button className="underline" onClick={() => go(`/attempt/${c.open.PRACTICE}`)}>Resume it</button> or end it before you start another.</p>}
    <form className="card grid gap-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void startAttempt({ mode: "PRACTICE", count: Number(count), ...(section ? { section } : domain ? { domain: Number(domain) } : {}), ...(difficulty && { difficulty }) }, setMsg); }}>
      <label className="text-sm">Domain<select className="field mt-1" value={domain} onChange={e => { setDomain(e.target.value); setSection(""); }}><option value="">All domains</option>{[1, 2, 3, 4, 5].map(d => <option key={d} value={d}>{d}. {DOMAIN[d]}</option>)}</select></label>
      <label className="text-sm">Subtopic<select className="field mt-1" value={section} onChange={e => { setSection(e.target.value); if (e.target.value) setDomain(e.target.value[0]!); }}><option value="">All subtopics</option>{c.sections.filter((s: any) => !domain || s.domain === Number(domain)).map((s: any) => <option key={s.section} value={s.section}>{s.section} {s.topic} ({s.bank})</option>)}</select></label>
      <label className="text-sm">Difficulty<select className="field mt-1" value={difficulty} onChange={e => setDifficulty(e.target.value)}><option value="">Any</option><option value="recall">Recall</option><option value="application">Application</option><option value="analysis">Analysis</option></select></label>
      <label className="text-sm">Questions<select className="field mt-1" value={count} onChange={e => setCount(e.target.value)}>{[5, 10, 20, 30, 50].map(n => <option key={n}>{n}</option>)}</select></label>
      {msg && <p role="alert" className="bad sm:col-span-2">{msg}</p>}<div><button className="btn-main" disabled={!!c.open.PRACTICE}>Start practice</button></div></form></Page>;
}

export function Report({ id }: { id: string }) {
  const { data: r, error } = useApi(`/attempts/${id}/report`); if (!r) return <Loading error={error} />;
  return <Page title={`${modeName(r.mode)} result`}>
    <section className="card flex flex-wrap items-end gap-x-10 gap-y-4"><div><p className="text-4xl font-semibold">{r.pct}%</p><p className="muted">{r.correct} of {r.n} correct</p></div>
      <div><p className="text-4xl font-semibold">{r.scaled}</p><p className="muted">Estimated scaled score, pass line 450</p></div><div><p className="text-xl font-semibold">{clock(r.seconds)}</p><p className="muted">{Math.round(r.seconds / r.n)} s per question</p></div>
      <div className="flex gap-2 sm:ml-auto"><a className="btn" href={`/api/attempts/${id}/export.pdf`}>PDF</a><a className="btn" href={`/api/attempts/${id}/export.csv`}>CSV</a><button className="btn-main" onClick={() => go(`/answers/${id}`)}>See answers</button></div>
      <p className="muted w-full">The scaled score is an estimate. ISACA does not publish its conversion, so this assumes that 70% correct equals 450.</p></section>
    <section className="card overflow-x-auto"><h2>Domains</h2><table><thead><tr><th>Domain</th><th className="w-1/4">Score</th><th></th><th>Exam weight</th><th>Share here</th><th>Avg. time</th></tr></thead><tbody>{r.domains.map((d: any) => <tr key={d.key}><td>{d.key}. {d.name}</td><td className="pt-3.5!"><Bar pct={d.pct} target={70} /></td><td className="whitespace-nowrap">{d.pct}% ({d.correct}/{d.n})</td><td>{d.target}%</td><td>{d.share}%</td><td>{d.avgSeconds} s</td></tr>)}</tbody></table></section>
    <section className="card overflow-x-auto"><h2>Weak topics, most important first</h2>{!r.weak.length ? <p className="muted">No wrong answers.</p> : <table><thead><tr><th>Subtopic</th><th>Correct</th><th>Exam weight</th><th>Manual pages</th><th></th></tr></thead><tbody>{r.weak.map((w: any) => <tr key={w.section}><td>{w.section} {w.topic}</td><td>{w.pct}%</td><td>{w.weight}%</td><td>{w.pages}</td><td><a className="underline" href={`#/practice?section=${w.section}`}>Practise<span className="sr-only"> {w.topic}</span></a></td></tr>)}</tbody></table>}
      {r.mode === "MOCK1" && <p className="muted mt-2">Mock 1 has about one question per subtopic, so treat each line as a hint rather than proof.</p>}</section>
    {r.plan && r.weak.length > 0 && <section className="card"><h2>Four-week study plan</h2><ol className="mt-2 grid gap-5 sm:grid-cols-2">{r.plan.map((w: any) => <li key={w.week}><p className="font-medium">Week {w.week}</p><p className="muted">{w.goal}</p><ul className="mt-1 space-y-1 text-sm">{w.topics.map((t: any) => <li key={t.section}><a className="underline" href={`#/practice?section=${t.section}`}>{t.section} {t.topic}</a>, pages {t.pages}</li>)}</ul></li>)}</ol></section>}
    <details className="card"><summary className="font-semibold">All subtopics</summary><table className="mt-2"><tbody>{[...r.sections].sort((a: any, b: any) => a.key.localeCompare(b.key, "en", { numeric: true })).map((s: any) => <tr key={s.key}><td>{s.key} {s.topic}</td><td>{s.correct}/{s.n}</td><td>{s.avgSeconds} s</td></tr>)}</tbody></table></details>
  </Page>;
}

export function Answers({ id }: { id: string }) {
  const { data: a, error } = useApi(`/attempts/${id}`), [wrong, setWrong] = useState(false); if (!a) return <Loading error={error} />;
  if (!a.submitted) return <p>This attempt is not finished. <a className="underline" href={`#/attempt/${id}`}>Continue</a></p>;
  return <Page title={`${modeName(a.mode)} answers`}><p className="flex flex-wrap gap-4"><a className="underline" href={`#/report/${id}`}>Back to result</a><label><input type="checkbox" checked={wrong} onChange={e => setWrong(e.target.checked)} /> Only wrong answers</label></p>
    {a.questions.map((q: any, n: number) => wrong && q.choice === q.solution.correct ? null : <article key={q.id} className="card space-y-3"><h2 className="text-base!">Question {n + 1}{!q.choice && <span className="bad"> (not answered)</span>}{q.flagged && " ⚑"}</h2><p className="max-w-prose">{q.stem}</p><Explained {...q} /><ReportButton id={q.id} /></article>)}</Page>;
}

export function Review() {
  const [kind, setKind] = useState("incorrect"), [domain, setDomain] = useState(""), { data, error } = useApi<any[]>(`/review?kind=${kind}${domain && `&domain=${domain}`}`), [i, setI] = useState(0), [pick, setPick] = useState<string | null>(null);
  const reset = () => { setI(0); setPick(null); }, q = data?.[Math.min(i, data.length - 1)];
  return <Page title="Review"><p className="muted">Try each question again before you see the explanation. A question leaves the incorrect list when you answer it correctly in a later mock, sprint or practice.</p>
    <div className="flex flex-wrap gap-3"><label className="text-sm">Show<select className="field mt-1" value={kind} onChange={e => { setKind(e.target.value); reset(); }}><option value="incorrect">Incorrect questions</option><option value="flagged">Flagged questions</option></select></label>
      <label className="text-sm">Domain<select className="field mt-1" value={domain} onChange={e => { setDomain(e.target.value); reset(); }}><option value="">All domains</option>{[1, 2, 3, 4, 5].map(d => <option key={d} value={d}>{d}. {DOMAIN[d]}</option>)}</select></label></div>
    {!data ? <Loading error={error} /> : !q ? <p className="card">Nothing to review here. Finish a mock, sprint or practice first.</p> : <section className="card space-y-4"><p className="muted">{i + 1} of {data.length} · {q.topic}</p><p className="max-w-prose text-[1.05rem] leading-relaxed">{q.stem}</p>
      {pick ? <Explained options={q.options} choice={pick} solution={q.solution} /> : <div className="space-y-2">{q.options.map((o: Option, n: number) => <button key={o.key} className="block w-full rounded-md border border-stone-400 p-3 text-left hover:bg-stone-50 dark:border-stone-600 dark:hover:bg-stone-800" onClick={() => setPick(o.key)}><b>{LETTERS[n]}.</b> {o.text}</button>)}</div>}
      {pick && <p className="muted">Your earlier answer: {q.options.find((o: Option) => o.key === q.choice)?.text ?? "none"}</p>}
      <div className="flex gap-2"><button className="btn" disabled={i === 0} onClick={() => { setI(i - 1); setPick(null); }}>Previous</button><button className="btn-main" disabled={i >= data.length - 1} onClick={() => { setI(i + 1); setPick(null); }}>Next</button></div><ReportButton key={q.id} id={q.id} /></section>}</Page>;
}

const heat = (p: number) => p >= 75 ? "bg-green-800 text-white" : p >= 60 ? "bg-amber-300 text-black" : "bg-red-800 text-white";
function Trend({ t }: { t: any[] }) {
  const W = 640, H = 200, x = (i: number) => t.length < 2 ? W / 2 : 50 + (i * (W - 100)) / (t.length - 1), y = (p: number) => 170 - p * 1.5;
  return <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[34rem]" role="img" aria-label={`Mock scores: ${t.map(m => `${modeName(m.mode)} ${m.pct}%`).join(", ")}`}>
    {[0, 50, 75, 100].map(p => <g key={p} className="fill-stone-600 dark:fill-stone-400"><line x1="36" x2={W} y1={y(p)} y2={y(p)} className={p === 75 ? "stroke-teal-700 dark:stroke-teal-300" : "stroke-stone-300 dark:stroke-stone-700"} strokeDasharray={p === 75 ? "5 4" : ""} /><text x="0" y={y(p) + 4} fontSize="12">{p}%</text></g>)}
    <polyline points={t.map((m, i) => `${x(i)},${y(m.pct)}`).join(" ")} fill="none" strokeWidth="2" className="stroke-teal-800 dark:stroke-teal-300" />
    {t.map((m, i) => <g key={m.id} className="fill-teal-800 dark:fill-teal-300"><circle cx={x(i)} cy={y(m.pct)} r="4" /><text x={x(i)} y={y(m.pct) - 9} fontSize="13" textAnchor="middle" fontWeight="600">{m.pct}%</text><text x={x(i)} y={H - 6} fontSize="12" textAnchor="middle" className="fill-stone-700 dark:fill-stone-300">{modeName(m.mode)}{m.retake ? " again" : ""}</text></g>)}</svg>;
}
export function Dashboard() {
  const { data: d, error } = useApi("/dashboard"), { data: hist } = useApi<any[]>("/attempts"); if (!d) return <Loading error={error} />;
  if (!d.answered) return <Page title="Progress"><p className="card">Nothing to show yet. <a className="underline" href="#/">Start with Mock 1</a>.</p></Page>;
  const cols = [...d.trend.map((t: any) => ({ id: t.id, name: modeName(t.mode), by: Object.fromEntries(t.domains.map((x: any) => [x.domain, x.pct])) })), { id: "bank", name: "Bank", by: Object.fromEntries(d.practice.map((x: any) => [x.key, x.pct])) }];
  return <Page title="Progress">
    <section className="card"><h2>Readiness: {({ ready: "ready", close: "nearly there", "not yet": "not yet" } as any)[d.readiness]}</h2><p className="muted">You are ready when two mocks in a row reach 75% or more on the first try.</p></section>
    {d.trend.length > 0 && <section className="card overflow-x-auto"><h2>Mock scores</h2><Trend t={d.trend} /></section>}
    <section className="card overflow-x-auto"><h2>Domain heat map</h2><table><thead><tr><th>Domain</th><th>Weight</th>{cols.map(c => <th key={c.id}>{c.name}</th>)}</tr></thead><tbody>{[1, 2, 3, 4, 5].map(n => <tr key={n}><td>{n}. {DOMAIN[n]}</td><td>{d.weights[n]}%</td>{cols.map(c => <td key={c.id}>{c.by[n] === undefined ? "–" : <span className={`inline-block w-16 rounded px-2 py-1 text-center ${heat(c.by[n])}`}>{c.by[n]}%</span>}</td>)}</tr>)}</tbody></table></section>
    <div className="grid gap-5 lg:grid-cols-2"><section className="card"><h2>Weakest topics</h2><p className="muted">Exam weight multiplied by error rate, all attempts</p><ol className="mt-2 space-y-1 text-sm">{d.weak.map((w: any) => <li key={w.section}><a className="underline" href={`#/practice?section=${w.section}`}>{w.section} {w.topic}</a>: {w.pct}% of {w.n}, pages {w.pages}</li>)}</ol></section>
      <section className="card"><h2>Confidence and accuracy</h2><table><thead><tr><th>How sure</th><th>Answers</th><th>Correct</th></tr></thead><tbody>{d.confidence.map((c: any) => <tr key={c.level}><td>{["", "Low", "Medium", "High"][c.level]}</td><td>{c.n}</td><td>{c.n ? `${c.pct}%` : "–"}</td></tr>)}</tbody></table><p className="muted mt-2">Many wrong answers at high confidence point to a misunderstanding, not a gap in memory.</p></section></div>
    <section className="card overflow-x-auto"><h2>Finished attempts</h2><table><thead><tr><th>Date</th><th>Type</th><th>Score</th><th></th></tr></thead><tbody>{hist?.map(h => <tr key={h.id}><td>{new Date(h.submitted_at).toLocaleDateString()}</td><td>{modeName(h.mode)}</td><td>{h.correct}/{h.n} ({Math.round((100 * h.correct) / h.n)}%)</td><td><a className="underline" href={`#/report/${h.id}`}>Open<span className="sr-only"> {modeName(h.mode)} result</span></a></td></tr>)}</tbody></table></section>
  </Page>;
}

export function Admin() {
  const [f, setF] = useState({ location: "", status: "", search: "", flagged: "", page: "0" }), list = useApi(`/admin/questions?${new URLSearchParams(f)}`), reports = useApi<any[]>("/admin/reports"), [edit, setEdit] = useState<any>(null);
  const set = (k: string, v: string) => setF({ ...f, page: "0", [k]: v }), open = reports.data?.filter(r => !r.resolved_at) ?? [];
  if (edit) return <Edit q={edit} close={saved => { setEdit(null); if (saved) list.reload(); }} />;
  return <Page title="Manage questions"><p className="muted">This page shows correct answers. Take your mocks before you browse them here.</p>
    <section className="card"><h2>Reported questions ({open.length})</h2>{open.map(r => <div key={r.id} className="border-t border-stone-200 py-2 text-sm dark:border-stone-800"><p>{r.question_id}: {r.note}</p><button className="underline" onClick={() => set("search", r.question_id)}>Find question</button> · <button className="underline" onClick={() => api(`/admin/reports/${r.id}/resolve`, "POST").then(reports.reload)}>Mark as handled</button></div>)}</section>
    <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Search<input className="field mt-1" placeholder="Id, words or concept" value={f.search} onChange={e => set("search", e.target.value)} /></label>
      <label className="text-sm">Product<select className="field mt-1" value={f.location} onChange={e => set("location", e.target.value)}><option value="">All</option>{["MOCK1", "MOCK2", "MOCK3", "MOCK4", "MOCK5", "DOMAIN_BANK"].map(x => <option key={x} value={x}>{x === "DOMAIN_BANK" ? "Domain bank" : modeName(x)}</option>)}</select></label>
      <label className="text-sm">Status<select className="field mt-1" value={f.status} onChange={e => set("status", e.target.value)}><option value="">All</option>{["draft", "approved", "retired"].map(x => <option key={x}>{x}</option>)}</select></label>
      <label className="pb-2 text-sm"><input type="checkbox" checked={f.flagged === "1"} onChange={e => set("flagged", e.target.checked ? "1" : "")} /> Everyone or no one correct</label></div>
    {!list.data ? <Loading error={list.error} /> : <section className="card overflow-x-auto"><p className="muted">{list.data.total} questions</p><table><thead><tr><th>Id</th><th>Question</th><th>Status</th><th>Answers</th><th>Correct</th><th>Time</th><th></th></tr></thead><tbody>{list.data.items.map((q: any) => <tr key={q.id}><td className="whitespace-nowrap">{q.id}</td><td className="min-w-72">{q.stem.slice(0, 140)}…{q.flag && <b className="bad"> {q.flag}</b>}</td><td>{q.status}</td><td>{q.n}</td><td>{q.n ? `${q.pct}%` : "–"}</td><td>{q.n ? `${q.secs} s` : "–"}</td><td><button className="underline" onClick={() => setEdit(q)}>Edit<span className="sr-only"> {q.id}</span></button></td></tr>)}</tbody></table>
      <div className="mt-3 flex gap-2"><button className="btn" disabled={f.page === "0"} onClick={() => setF({ ...f, page: String(+f.page - 1) })}>Previous</button><button className="btn" disabled={(+f.page + 1) * 25 >= list.data.total} onClick={() => setF({ ...f, page: String(+f.page + 1) })}>Next</button></div></section>}</Page>;
}
function Edit({ q, close }: { q: any; close: (saved: boolean) => void }) {
  const [x, setX] = useState(q), [msg, setMsg] = useState(""), area = (label: string, v: string, on: (v: string) => void) => <label className="block text-sm">{label}<textarea className="field mt-1 field-sizing-content" value={v ?? ""} onChange={e => on(e.target.value)} /></label>;
  return <Page title={`Edit ${q.id}`}><form className="card space-y-4" onSubmit={e => { e.preventDefault(); const w = Object.fromEntries(LETTERS.filter(k => k !== x.correct).map(k => [k, x.rationale_wrong[k] ?? ""])); api(`/admin/questions/${q.id}`, "PUT", { ...x, rationale_wrong: w }).then(() => close(true), er => setMsg(er.message)); }}>
    {area("Question", x.stem, v => setX({ ...x, stem: v }))}{LETTERS.map(k => <div key={k}>{area(`Option ${k}`, x.options[k], v => setX({ ...x, options: { ...x.options, [k]: v } }))}{k !== x.correct && area(`Why ${k} is wrong`, x.rationale_wrong[k], v => setX({ ...x, rationale_wrong: { ...x.rationale_wrong, [k]: v } }))}</div>)}
    <div className="grid gap-4 sm:grid-cols-3">{([["Correct answer", "correct", LETTERS], ["Difficulty", "difficulty", ["recall", "application", "analysis"]], ["Status", "status", ["draft", "approved", "retired"]]] as const).map(([l, k, o]) => <label key={k} className="text-sm">{l}<select className="field mt-1" value={x[k]} onChange={e => setX({ ...x, [k]: e.target.value })}>{o.map(v => <option key={v}>{v}</option>)}</select></label>)}</div>
    {area("Why the correct answer is right", x.rationale_correct, v => setX({ ...x, rationale_correct: v }))}{area("Manual reference", x.book_reference, v => setX({ ...x, book_reference: v }))}
    <label className="block text-sm"><input type="checkbox" checked={x.fixed_order} onChange={e => setX({ ...x, fixed_order: e.target.checked })} /> Keep the options in this order (do not shuffle)</label>
    <p className="muted">Retired and draft questions are left out of new attempts. A question always stays in its own product, and finished attempts keep their scores.</p>
    {msg && <p role="alert" className="bad">{msg}</p>}<button className="btn-main">Save</button> <button type="button" className="btn" onClick={() => close(false)}>Cancel</button></form></Page>;
}
