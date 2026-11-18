import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createApp } from "./app.ts";
import { loadKek } from "./crypto.ts";
import { openDb } from "./db.ts";
import { resetOwner } from "./users.ts";

const dataDir = resolve(process.env.GHOSTBUILDER_DATA ?? "./data");
const port = Number(process.env.PORT ?? 4747);
const host = process.env.HOST ?? "127.0.0.1"; // loopback by default; put a TLS proxy in front to expose it
const db = openDb(join(dataDir, "ghostbuilder.db"));
const kek = loadKek(join(dataDir, "kek.key"));

// Recovery: `--reset-owner <username>` prints a one-time link and exits (nothing else is started).
const ri = process.argv.indexOf("--reset-owner");
if (ri >= 0) {
  const who = process.argv[ri + 1]; if (!who) { console.error("Usage: main.ts --reset-owner <username>"); process.exit(2); }
  try { console.log(`Open this link within 72 hours to choose a new password (every other way in was cleared):\n${resetOwner(db, who, process.env.GHOSTBUILDER_PUBLIC_URL ?? `http://${process.env.HOST ?? "127.0.0.1"}:${port}`)}`); process.exit(0); }
  catch (e) { console.error((e as Error).message); process.exit(1); }
}

// Optional: point the image providers at mirrors (JSON, e.g. {"unsplashApi":"https://…","allowedHosts":["cdn.example.com"]}).
let imageProviders: Record<string, unknown> | undefined;
if (process.env.GHOSTBUILDER_IMAGE_PROVIDERS) { try { imageProviders = JSON.parse(process.env.GHOSTBUILDER_IMAGE_PROVIDERS); } catch { console.error("GHOSTBUILDER_IMAGE_PROVIDERS must be valid JSON"); process.exit(1); } }
const root = new Hono();
const publicUrl = process.env.GHOSTBUILDER_PUBLIC_URL;
if (publicUrl && !/^https?:\/\/[^\s/]+/.test(publicUrl)) { console.error("GHOSTBUILDER_PUBLIC_URL must be an http(s) URL"); process.exit(1); }
root.route("/", createApp({ db, kek, dataDir, secureCookies: process.env.GHOSTBUILDER_SECURE_COOKIES === "1", publicUrl, trustProxy: process.env.GHOSTBUILDER_TRUST_PROXY === "1", imageProviders: imageProviders as any, speed: { ...(process.env.GHOSTBUILDER_PSI_KEY ? { apiKey: process.env.GHOSTBUILDER_PSI_KEY } : {}), ...(process.env.GHOSTBUILDER_PSI_API ? { psiApi: process.env.GHOSTBUILDER_PSI_API } : {}) } }));
const webDist = resolve(process.env.GHOSTBUILDER_WEB ?? "./apps/web/dist");
if (existsSync(webDist)) {
  root.use("/*", serveStatic({ root: webDist.replace(process.cwd() + "/", "./") }));
  root.get("*", serveStatic({ path: join(webDist, "index.html").replace(process.cwd() + "/", "./") }));
}
serve({ fetch: root.fetch, port, hostname: host }, (i) => console.log(`Ghost-Editor listening on http://${host}:${i.port} (data: ${dataDir})`));
