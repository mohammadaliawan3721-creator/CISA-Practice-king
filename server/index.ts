import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.ts";
import { openDb } from "./db.ts";
import { importPool } from "./import.ts";

const path = process.env.DB_PATH ?? "data/app.db", port = Number(process.env.PORT ?? 3000), host = process.env.HOST ?? "127.0.0.1"; // this computer only, unless you change HOST
mkdirSync(dirname(path), { recursive: true });
const db = openDb(path), json = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
if (!db.prepare("SELECT 1 FROM questions").get()) console.log("First start, loading questions:", importPool(db, json(existsSync(new URL("../data/pool.json", import.meta.url)) ? "pool.json" : "sample20.json"), json("sections.json")).map(x => `${x.location} ${x.n}`).join(", "));
createApp(db, { secureCookies: process.env.SECURE_COOKIES === "1", openSignup: process.env.OPEN_SIGNUP !== "0" }).listen(port, host, e => { if (e) throw e; console.log(`Open http://${host === "0.0.0.0" ? "localhost" : host}:${port}`); });
