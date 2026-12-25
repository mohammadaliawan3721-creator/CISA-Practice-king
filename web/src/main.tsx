import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Exam } from "./Exam.tsx";
import { api, ApiError, go, Loading } from "./lib.tsx";
import { Admin, Answers, Dashboard, Home, Practice, Report, Review } from "./Pages.tsx";
import "./style.css";

function Login({ done }: { done: (m: any) => void }) {
  const [isNew, setNew] = useState(false), [msg, setMsg] = useState("");
  return <form className="card mx-auto mt-16 max-w-sm space-y-4" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); api(isNew ? "/register" : "/login", "POST", Object.fromEntries(f)).then(done, x => setMsg(x.message)); }}>
    <h1>{isNew ? "Create your account" : "CISA Practice"}</h1><label className="block text-sm">Email<input className="field mt-1" name="email" type="email" required autoComplete="email" /></label>
    <label className="block text-sm">Password{isNew && " (10 characters or more)"}<input className="field mt-1" name="password" type="password" required minLength={10} autoComplete={isNew ? "new-password" : "current-password"} /></label>
    {msg && <p role="alert" className="bad">{msg}</p>}<button className="btn-main w-full">{isNew ? "Create account" : "Sign in"}</button>
    <button type="button" className="text-sm underline" onClick={() => { setNew(!isNew); setMsg(""); }}>{isNew ? "I already have an account" : "Create an account"}</button></form>;
}
function App() {
  const [me, setMe] = useState<any>(), [hash, setHash] = useState(location.hash), [error, setError] = useState("");
  useEffect(() => { const f = () => { setHash(location.hash); scrollTo({ top: 0 }); }; addEventListener("hashchange", f); api("/me").then(setMe, e => e instanceof ApiError && e.status === 401 ? setMe(null) : setError("The server cannot be reached.")); return () => removeEventListener("hashchange", f); }, []);
  if (me === undefined) return <main className="p-8"><Loading error={error} /></main>;
  if (!me) return <main className="p-4"><Login done={setMe} /></main>;
  const [path = "", query] = hash.replace(/^#\/?/, "").split("?"), [page, id = ""] = path.split("/");
  const links = [["", "Exams"], ["practice", "Practice"], ["review", "Review"], ["progress", "Progress"], ...(me.isAdmin ? [["admin", "Manage"]] : [])];
  const theme = () => { localStorage.theme = document.documentElement.classList.toggle("dark") ? "dark" : "light"; };
  return <><a href="#main" className="sr-only focus:not-sr-only" onClick={e => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
    <header className="border-b border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900"><nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 text-sm">
      {links.map(([p, t]) => <a key={p} href={`#/${p}`} aria-current={page === p ? "page" : undefined} className="py-2 aria-[current=page]:font-semibold aria-[current=page]:underline aria-[current=page]:underline-offset-8">{t}</a>)}
      <button className="ml-auto py-2" onClick={theme}>Light or dark</button><button className="py-2" onClick={() => api("/logout", "POST").then(() => { setMe(null); go("/"); })}>Sign out</button></nav></header>
    <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none">{page === "attempt" ? <Exam key={id} id={id} /> : page === "report" ? <Report key={id} id={id} /> : page === "answers" ? <Answers key={id} id={id} /> : page === "practice" ? <Practice key={query} params={new URLSearchParams(query)} /> : page === "review" ? <Review /> : page === "progress" ? <Dashboard /> : page === "admin" && me.isAdmin ? <Admin /> : <Home me={me} setMe={setMe} />}</main></>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
