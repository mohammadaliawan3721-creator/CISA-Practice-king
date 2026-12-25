# Test plan

## Automated: `npm test`

| Area | Checked |
|---|---|
| Import | Malformed items, duplicate ids and duplicate stems across products are refused and nothing is saved |
| Sample and real pool | The sample imports. If `data/pool.json` exists: counts per product and domain, all items valid, no duplicates |
| Mocks | Only the mock's own questions, key hidden until submission, resume, stable option order, server closes the exam at 240 minutes |
| Practice and sprint | Domain bank only, feedback after answering, unanswered practice questions do not count |
| Scoring | Scaled estimate, weak-topic order, study plan, readiness, retakes ignored for readiness |
| Locked sequence | Opens after Mock 1 and the practice target |
| Review and dashboard | Latest answer decides, confidence and trend figures |
| Admin | Admin only, edits validated, retired questions disappear from new attempts and never change product |
| Security | Password hashing, cookie flags, users cannot see each other's attempts, cross-site posts refused, login limit |

## By hand, before a release

1. Create an account, start a sprint, answer with A to D, N, P and F, reload the page: the answers are still there.
2. Stop the server, answer a question: "Not saved yet" appears. Start the server: it changes to "Saved".
3. Submit, open the result, the answers, the PDF and the CSV.
4. Check Exams, Practice, Review, Progress and Manage in light and dark mode at 375 px width, without sideways page scrolling.
5. Go through one exam with the keyboard only, then with a screen reader.
6. `docker compose up --build`, create an account, restart the container: the account is still there.
