# CISA Practice (unofficial)

A free practice exam app for people preparing for the CISA exam: timed mocks, a question bank with explanations, a gap report and progress tracking. It runs on your own computer, with no tracking and no outside services.

![Practice question with the explanation of each option](docs/practice.jpg)
![Result with the score for each domain](docs/report.jpg)

> **Not affiliated with, endorsed or approved by ISACA.** CISA and ISACA are trademarks of ISACA. The questions are original study questions, not real exam questions, and no expert has reviewed them.

**What is included:** the app and 20 sample questions. The full question set is not published, because it was written from a copyrighted book. Until you [import your own questions](#import-questions), the mocks are empty; practice, sprint and review work with the sample.

## Start it

You need Node.js 24 or newer. On Windows, use a folder with a short path, such as `C:\cisa-practice`.

```powershell
npm ci
npm run build
npm start
```

Open http://127.0.0.1:3000 and create an account. **The first account becomes the admin.** The first start loads the questions into `data/app.db`: your own `data/pool.json` if there is one, otherwise the sample.

With Docker instead: `docker compose up --build`, then open http://localhost:3000.

## Use it

| Mode | What it does |
|---|---|
| Mock 1 | 60 questions, no time limit. Ends with a gap report and a four-week plan |
| Mocks 2 to 5 | 150 fixed questions each, 240 minutes, submitted automatically at time-out |
| Domain practice | Bank questions by domain, subtopic and difficulty, with the explanation after each answer |
| Timed sprint | 25 bank questions in 30 minutes |
| Review | Questions you got wrong or flagged |

Keys in an exam: A to D answer, N next, P previous, F flag. Answers save as you go, so you can close the page and resume. The clock of a timed exam keeps running.

The scaled score is an **estimate**: ISACA does not publish its conversion, so the app assumes that 70% correct equals 450. Change `ASSUMED_PASS_RAW` in `server/scoring.ts` if you prefer another value.

Admins get a Manage page to edit, approve or retire questions, handle reports and see statistics. It shows the correct answers, so take the mocks first.

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| `PORT`, `HOST` | 3000, 127.0.0.1 | Address. Other computers can only connect if you change `HOST` |
| `DB_PATH` | data/app.db | Database file |
| `OPEN_SIGNUP` | 1 | 0 stops new accounts |
| `SECURE_COOKIES` | 0 | Set to 1 behind HTTPS |

Before you put the app on a public server: use HTTPS through a reverse proxy, set `SECURE_COOKIES=1`, and create the admin account first. Only publish questions that you have the right to share.

**Backup:** stop the app and copy the database file.

## Import questions

```powershell
npm run import -- my-questions.json
```

The import checks every item and stops without changing anything if one is malformed, or if an id or question text already exists in any product. `data/sample20.json` shows the format. To replace the sample with a full set, save yours as `data/pool.json` (git ignores it) and start with a new `DB_PATH`.

## Structure

```
server/schema.sql   database tables and rules
server/validate.ts  checks for one question
server/import.ts    import and duplicate check
server/scoring.ts   scores, weak topics, plan, readiness
server/app.ts       API
server/export.ts    CSV and PDF
web/src             screens (React, Tailwind)
data                questions and subtopics
test                automated tests, see TEST_PLAN.md
```

## Built with

React, TypeScript, Tailwind, Express and SQLite. The app and its sample questions were made with the help of AI (Claude).

## License

[MIT](LICENSE) for the code. ISACA's names and trademarks are not covered.
