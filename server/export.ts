import PDFDocument from "pdfkit";
import { DOMAINS, PASS } from "./scoring.ts";

const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; }; // the quote mark stops spreadsheet formulas
export function attemptCsv(rows: any[]) {
  const head = ["No", "Question id", "Domain", "Subtopic", "Difficulty", "Question", "Your answer", "Correct answer", "Result", "Flagged", "Confidence (1-3)", "Seconds", "Manual reference"];
  const body = rows.map((x, i) => { const o = JSON.parse(x.options);
    return [i + 1, x.question_id, x.domain, `${x.section} ${x.topic}`, x.difficulty, x.stem, o[x.choice] ?? "", o[x.correct], x.is_correct ? "correct" : x.choice ? "wrong" : "not answered", x.flagged ? "yes" : "", x.confidence, x.seconds, x.book_reference]; });
  return "\uFEFF" + [head, ...body].map(r => r.map(cell).join(",")).join("\r\n");
}

export function attemptPdf(r: any, out: NodeJS.WritableStream) {
  const d = new PDFDocument({ size: "A4", margin: 50, info: { Title: `CISA practice report: ${r.mode}` } }); d.pipe(out);
  const h = (t: string) => d.moveDown().fontSize(13).font("Helvetica-Bold").text(t).fontSize(10).font("Helvetica").moveDown(0.3), min = (s: number) => `${Math.floor(s / 60)} min`;
  d.fontSize(18).font("Helvetica-Bold").text(`${r.mode.replace("MOCK", "Mock ")} report`).fontSize(10).font("Helvetica").text(new Date(r.submittedAt).toISOString().slice(0, 10)).moveDown();
  d.text(`Score: ${r.correct} of ${r.n} (${r.pct}%)`).text(`Estimated scaled score: ${r.scaled} of 800 (pass line ${PASS}). This is an estimate; ISACA does not publish its conversion.`).text(`Time used: ${min(r.seconds)}`);
  h("Domains"); for (const x of r.domains) d.text(`${x.key}. ${x.name}: ${x.correct}/${x.n} (${x.pct}%), exam weight ${x.target}%, ${x.avgSeconds} s per question`);
  h("Weak topics, most important first"); if (!r.weak.length) d.text("None.");
  for (const w of r.weak) d.text(`${w.section} ${w.topic}: ${w.pct}% correct, manual pages ${w.pages}`);
  if (r.plan) { h("Four-week study plan"); for (const w of r.plan) { d.font("Helvetica-Bold").text(`Week ${w.week}: ${w.goal}`).font("Helvetica"); for (const t of w.topics) d.text(`   ${t.section} ${t.topic}, pages ${t.pages}`); d.moveDown(0.4); } }
  h("Subtopics"); for (const s of [...r.sections].sort((a: any, b: any) => a.key.localeCompare(b.key, "en", { numeric: true }))) d.text(`${s.key} ${s.topic}: ${s.correct}/${s.n}`);
  d.moveDown().fontSize(8).text(`Domains: ${Object.entries(DOMAINS).map(([k, v]) => `${k} ${v}`).join("; ")}`); d.end();
}
