import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, clock, Explained, go, LETTERS, Loading, modeName, ReportButton, type Option, type Solution } from "./lib.tsx";

type Q = { id: string; stem: string; options: Option[]; choice: string | null; flagged: boolean; confidence: number | null; seconds: number; solution?: Solution; topic?: string };
type A = { id: number; mode: string; position: number; submitted: boolean; remainingMs: number | null; questions: Q[] };

export function Exam({ id }: { id: string }) {
  const [a, setA] = useState<A>(), [i, setI] = useState(0), [left, setLeft] = useState<number | null>(null), [error, setError] = useState(""), [saving, setSaving] = useState<"ok" | "retry">("ok"), [confirm, setConfirm] = useState(false), [grid, setGrid] = useState(false);
  const end = useRef<number | null>(null), shown = useRef(Date.now()), chain = useRef(Promise.resolve()), dead = useRef(false), stem = useRef<HTMLParagraphElement>(null), dialog = useRef<HTMLDialogElement>(null), ending = useRef(false);

  useEffect(() => { dead.current = false; api<A>(`/attempts/${id}`).then(d => { if (d.submitted) return go(`/report/${id}`); setA(d); setI(Math.min(d.position, d.questions.length - 1)); end.current = d.remainingMs === null ? null : Date.now() + d.remainingMs; shown.current = Date.now(); }, e => setError(e.message)); return () => { dead.current = true; }; }, [id]);

  // Saves run one after another and are retried until they arrive, so a short connection loss costs nothing.
  const save = useCallback((q: Q, body: object, position: number) => {
    const seconds = Math.round((Date.now() - shown.current) / 1000); shown.current = Date.now();
    const next = chain.current.then(async () => {
      for (;;) {
        try { const r = await api(`/attempts/${id}/answers/${q.id}`, "PUT", { ...body, seconds, position }); setSaving("ok"); if (r.solution) setA(x => x && { ...x, questions: x.questions.map(y => y.id === q.id ? { ...y, ...r } : y) }); return; }
        catch (e) { if (e instanceof ApiError && e.status < 500) { if (e.status === 409) go(`/report/${id}`); else setError(e.message); return; } setSaving("retry"); if (dead.current) return; await new Promise(f => setTimeout(f, 3000)); }
      }
    });
    chain.current = next; return next;
  }, [id]);
  const submit = useCallback(async () => {
    if (ending.current) return; ending.current = true;
    try { if (a) await save(a.questions[i]!, {}, i); await api(`/attempts/${id}/submit`, "POST"); go(`/report/${id}`); } catch (e) { ending.current = false; setError((e as Error).message); }
  }, [a, i, id, save]);

  useEffect(() => { if (!a || end.current === null) return; const tick = () => { const s = Math.max(0, Math.ceil((end.current! - Date.now()) / 1000)); setLeft(s); if (s === 0) void submit(); }; tick(); const t = setInterval(tick, 1000); return () => clearInterval(t); }, [a, submit]);
  const patch = (body: Partial<Q>) => { if (!a) return; const q = a.questions[i]!; setA({ ...a, questions: a.questions.map((y, n) => n === i ? { ...y, ...body } : y) }); void save(q, body, i); };
  const move = (n: number) => { if (!a || n < 0 || n >= a.questions.length || n === i) return; void save(a.questions[i]!, {}, n); setI(n); setGrid(false); requestAnimationFrame(() => { stem.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); }); };
  const pick = (k: string) => { const q = a?.questions[i]; if (q && !(practice && q.choice)) patch({ choice: k }); };
  const practice = a?.mode === "PRACTICE";

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!a || confirm || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input:not([type=radio]),textarea,select")) return;
      const k = e.key.toUpperCase(), n = LETTERS.indexOf(k), q = a.questions[i]!;
      if (n >= 0) pick(q.options[n]!.key); else if (k === "N") move(i + 1); else if (k === "P") move(i - 1); else if (k === "F") patch({ flagged: !q.flagged }); else return;
      e.preventDefault();
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  });
  useEffect(() => { if (confirm) dialog.current?.showModal(); }, [confirm]);

  if (!a) return <Loading error={error} />;
  const q = a.questions[i]!, total = a.questions.length, answered = a.questions.filter(x => x.choice).length;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-stone-300 pb-3 dark:border-stone-700">
      <h1 className="text-lg!">{modeName(a.mode)}</h1><span className="muted">Question {i + 1} of {total} · {answered} answered</span>
      {left !== null && <span role="timer" className={`font-mono text-lg font-semibold ${left < 300 ? "bad" : ""}`}><span className="sr-only">Time left </span>{clock(left)}</span>}
      <span role="status" className={`muted ${saving === "retry" ? "bad!" : ""}`}>{saving === "retry" ? "Not saved yet, trying again…" : "Saved"}</span>
      <button className="btn ml-auto" onClick={() => setConfirm(true)}>{practice ? "End practice" : "Submit"}</button>
    </div>
    <p className="sr-only" role="alert">{left === 300 ? "Five minutes left" : ""}</p>
    {error && <p role="alert" className="bad">{error}</p>}
    <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
      <section className="card space-y-4" aria-label={`Question ${i + 1}`}>
        <p ref={stem} tabIndex={-1} id="stem" className="max-w-prose text-[1.05rem] leading-relaxed outline-none">{q.stem}</p>
        {practice && q.solution ? <Explained options={q.options} choice={q.choice} solution={q.solution} topic={q.topic} /> :
          <div role="radiogroup" aria-labelledby="stem" className="space-y-2">{q.options.map((o, n) => <label key={o.key} className={`flex cursor-pointer gap-3 rounded-md border p-3 has-focus-visible:outline-2 has-focus-visible:outline-teal-700 dark:has-focus-visible:outline-teal-300 ${q.choice === o.key ? "border-teal-800 bg-teal-50 dark:border-teal-300 dark:bg-teal-950" : "border-stone-400 hover:bg-stone-50 dark:border-stone-600 dark:hover:bg-stone-800"}`}>
            <input type="radio" name={q.id} className="mt-1.5 accent-teal-800 dark:accent-teal-300" checked={q.choice === o.key} onChange={() => pick(o.key)} /><span><b>{LETTERS[n]}.</b> {o.text}</span></label>)}</div>}
        <div className="flex flex-wrap items-center gap-3">
          <fieldset className="flex items-center gap-1 text-sm"><legend className="sr-only">How sure are you?</legend><span className="muted mr-1" aria-hidden="true">How sure?</span>
            {["Low", "Medium", "High"].map((t, n) => <button key={t} className={`btn min-h-9! px-3! ${q.confidence === n + 1 ? "border-teal-800! bg-teal-50! dark:border-teal-300! dark:bg-teal-950!" : ""}`} aria-pressed={q.confidence === n + 1} onClick={() => patch({ confidence: n + 1 })}>{t}</button>)}</fieldset>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
          <button className="btn" disabled={i === 0} onClick={() => move(i - 1)}>Previous</button><button className="btn-main" disabled={i === total - 1} onClick={() => move(i + 1)}>Next</button>
          <button className="btn" aria-pressed={q.flagged} onClick={() => patch({ flagged: !q.flagged })}>{q.flagged ? "⚑ Flagged" : "⚐ Flag"}</button><button className="btn lg:hidden" aria-expanded={grid} onClick={() => setGrid(!grid)}>All questions</button></div>
        <ReportButton key={q.id} id={q.id} />
      </section>
      <nav aria-label="Question navigator" className={`${grid ? "" : "hidden"} self-start lg:block`}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.4rem,1fr))] gap-1.5">{a.questions.map((x, n) => <button key={x.id} onClick={() => move(n)} aria-current={n === i ? "true" : undefined} aria-label={`Question ${n + 1}${x.choice ? ", answered" : ", not answered"}${x.flagged ? ", flagged" : ""}`}
          className={`relative h-9 rounded border text-sm ${x.choice ? "border-teal-800 bg-teal-800 text-white dark:border-teal-300 dark:bg-teal-300 dark:text-stone-950" : "border-stone-400 bg-white dark:border-stone-600 dark:bg-stone-900"} ${n === i ? "ring-2 ring-stone-900 ring-offset-1 dark:ring-white dark:ring-offset-stone-950" : ""}`}>{n + 1}{x.flagged && <span aria-hidden="true" className="absolute -top-1.5 -right-1 rounded-sm bg-amber-300 px-0.5 text-[0.65rem] text-black">⚑</span>}</button>)}</div>
        <p className="muted mt-3">Filled = answered, ⚑ = flagged</p><p className="muted hidden lg:block">Keys: A–D answer, N next, P previous, F flag</p></nav>
    </div>
    {confirm && <dialog ref={dialog} onClose={() => setConfirm(false)} className="card m-auto max-w-md space-y-3 text-inherit backdrop:bg-black/50"><h2>{practice ? "End this practice?" : "Submit your answers?"}</h2>
      <p>{total - answered ? `${total - answered} of ${total} questions have no answer. ${practice ? "They will not count." : "They will count as wrong."}` : "All questions are answered."} {!practice && "You cannot change answers afterwards."}</p>
      <div className="flex gap-2"><button className="btn-main" onClick={() => { setConfirm(false); void submit(); }}>{practice ? "End practice" : "Submit"}</button><button className="btn" onClick={() => setConfirm(false)}>Keep going</button></div></dialog>}
  </div>;
}
