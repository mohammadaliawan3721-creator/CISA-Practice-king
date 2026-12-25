import { useEffect, useState, type ReactNode } from "react";

export class ApiError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }
export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch("/api" + path, { method, ...(method === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error ?? "The server did not answer correctly.");
  return j;
}
export function useApi<T = any>(path: string) {
  const [data, setData] = useState<T>(), [error, setError] = useState(""), [n, setN] = useState(0);
  useEffect(() => { let on = true; setError(""); api<T>(path).then(d => on && setData(d), e => on && setError(e.message)); return () => { on = false; }; }, [path, n]);
  return { data, error, reload: () => setN(x => x + 1) };
}
export const go = (to: string) => { location.hash = to; };
export const modeName = (m: string) => ({ PRACTICE: "Domain practice", SPRINT: "Timed sprint" })[m] ?? m.replace("MOCK", "Mock ");
export const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const LETTERS = ["A", "B", "C", "D"];
export type Option = { key: string; text: string };
export type Solution = { correct: string; rationaleCorrect: string; rationaleWrong: Record<string, string>; reference: string };

export const Loading = ({ error }: { error?: string }) => <p role={error ? "alert" : "status"} className={error ? "bad" : "muted"}>{error || "Loading…"}</p>;
export function Bar({ pct, target }: { pct: number; target?: number }) {
  return <div className="relative h-2.5 rounded bg-stone-200 dark:bg-stone-700" aria-hidden="true"><div className="h-full rounded bg-teal-700 dark:bg-teal-300" style={{ width: `${pct}%` }} />
    {target !== undefined && <div className="absolute -top-1 h-4.5 w-0.5 bg-stone-900 dark:bg-white" style={{ left: `${target}%` }} />}</div>;
}
export async function startAttempt(body: object, fail: (m: string) => void) { try { go(`/attempt/${(await api("/attempts", "POST", body)).id}`); } catch (e) { fail((e as Error).message); } }

/** Options with the right answer, the user's choice and the reasons. */
export function Explained({ options, choice, solution, topic }: { options: Option[]; choice: string | null; solution: Solution; topic?: string }) {
  return <div className="space-y-2">
    {options.map((o, i) => { const right = o.key === solution.correct, mine = o.key === choice;
      return <div key={o.key} className={`rounded-md border p-3 ${right ? "border-green-700 bg-green-50 dark:border-green-400 dark:bg-green-950" : mine ? "border-red-700 bg-red-50 dark:border-red-400 dark:bg-red-950" : "border-stone-300 dark:border-stone-700"}`}>
        <p><b>{LETTERS[i]}.</b> {o.text} {(right || mine) && <b className={right ? "good" : "bad"}>{right ? (mine ? "Correct, your answer" : "Correct answer") : "Your answer"}</b>}</p>
        <p className="mt-1 text-sm text-stone-700 dark:text-stone-300">{right ? solution.rationaleCorrect : solution.rationaleWrong[o.key]}</p></div>; })}
    <p className="muted">Manual: {solution.reference}{topic && <> · Subtopic {topic}</>}</p>
  </div>;
}
export function ReportButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false), [note, setNote] = useState(""), [msg, setMsg] = useState("");
  if (msg === "ok") return <p role="status" className="muted">Thanks, your report was saved.</p>;
  if (!open) return <button className="muted underline" onClick={() => setOpen(true)}>Report this question</button>;
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); api("/reports", "POST", { questionId: id, note }).then(() => setMsg("ok"), x => setMsg(x.message)); }}>
    <label className="block text-sm">What is wrong with this question?<textarea autoFocus className="field mt-1" required maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
    {msg && <p role="alert" className="bad">{msg}</p>}<button className="btn">Send report</button> <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></form>;
}
export const Page = ({ title, children }: { title: string; children: ReactNode }) => { useEffect(() => { document.title = `${title} · CISA Practice`; }, [title]); return <div className="space-y-5"><h1>{title}</h1>{children}</div>; };
