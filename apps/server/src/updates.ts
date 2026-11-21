import type { Context, Hono } from "hono";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, renameSync, openSync, readSync, closeSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import type { Auth, Principal } from "./auth.ts";
import { HttpError } from "./errors.ts";

export interface UpdateOpts {
  /** Folder shared with the host updater (compose mounts ./update here). */ dir: string;
  /** Commit this build was made from (VESTMENT_COMMIT, set at image build time). */ commit?: string; built?: string; version?: string;
  repo?: string; branch?: string; api?: string; /** read-only GitHub token for a private repository */ token?: string; check?: boolean; now?: () => number;
  /** GET a JSON document (tests replace it). */ fetchJson?: (url: string) => Promise<any>;
}
type Deps = { app: Hono; auth: Auth; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal } & { opts: UpdateOpts };

const SHA = /^[0-9a-f]{7,40}$/;
const heartbeatFresh = 3 * 60_000, runStale = 20 * 60_000, cacheMs = 10 * 60_000;
const readJson = (f: string): any => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return undefined; } };
/** The last `max` bytes of a text file as lines, control characters removed. */
const tail = (f: string, max = 6000): string[] => {
  try { const size = statSync(f).size, len = Math.min(size, max), fd = openSync(f, "r"), b = Buffer.alloc(len); readSync(fd, b, 0, len, size - len); closeSync(fd);
    return b.toString("utf8").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").split("\n").filter(Boolean).slice(-40).map((l) => l.slice(0, 300)); } catch { return []; }
};

export function mountUpdateRoutes({ app, auth, audit, principalOf, opts }: Deps) {
  const now = opts.now ?? Date.now; const repo = opts.repo ?? "personalcyber/vestment", branch = opts.branch ?? "main", api = (opts.api ?? "https://api.github.com").replace(/\/+$/, "");
  const get = opts.fetchJson ?? (async (url: string) => {
    const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "Vestment-update-check" }; if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(r.status === 429 || (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") ? "GitHub is rate-limiting update checks; try again later."
      : r.status === 404 || r.status === 401 || r.status === 403 ? `GitHub answered ${r.status}: ${opts.token ? "the token cannot read this repository (it needs read access to Contents), or the repository name is wrong." : "the repository is private or the name is wrong. For a private repository set VESTMENT_UPDATE_TOKEN to a read-only GitHub token."}`
      : `GitHub answered ${r.status}.`);
    return r.json(); });
  const current = (opts.commit ?? "").toLowerCase(); const known = SHA.test(current);
  const reqFile = join(opts.dir, "request.json"), statusFile = join(opts.dir, "status.json"), beatFile = join(opts.dir, "watcher.json"), logFile = join(opts.dir, "update.log");
  try { mkdirSync(opts.dir, { recursive: true }); } catch { /* reported when a request is made */ }

  let cache: { at: number; value: any } | null = null;
  const latest = async (force: boolean) => {
    if (opts.check === false) return { disabled: true };
    if (cache && !force && now() - cache.at < cacheMs) return cache.value;
    if (cache && force && now() - cache.at < 30_000) return cache.value; // "check now" is not a way to hammer GitHub
    let value: any;
    try {
      const head = await get(`${api}/repos/${repo}/commits/${branch}`); const sha = String(head.sha ?? "").toLowerCase(); if (!SHA.test(sha)) throw new Error("GitHub sent an unexpected answer.");
      value = { sha, message: String(head.commit?.message ?? "").split("\n")[0].slice(0, 200), date: head.commit?.committer?.date ?? head.commit?.author?.date ?? null, url: String(head.html_url ?? ""), relation: known ? (sha === current ? "identical" : "unknown") : "unknown", ahead: 0, commits: [] as any[] };
      if (known && sha !== current) {
        try {
          const cmp = await get(`${api}/repos/${repo}/compare/${current}...${sha}`);
          value.relation = ["ahead", "behind", "diverged", "identical"].includes(cmp.status) ? cmp.status : "unknown"; value.ahead = Number(cmp.ahead_by) || 0;
          value.commits = (Array.isArray(cmp.commits) ? cmp.commits : []).slice(-20).reverse().map((c: any) => ({ sha: String(c.sha ?? "").slice(0, 7), message: String(c.commit?.message ?? "").split("\n")[0].slice(0, 200), date: c.commit?.author?.date ?? null }));
        } catch { /* the newest commit is still shown */ }
      }
    } catch (e) { value = { error: (e as Error).message }; }
    cache = { at: now(), value }; return value;
  };

  /** Where the host updater is: waiting for it, running, or what the last run did. */
  const progress = () => {
    const beat = readJson(beatFile); const beatAge = beat?.at ? now() - Date.parse(beat.at) : Infinity; const watcher = { active: beatAge < heartbeatFresh, lastSeen: beat?.at ?? null };
    const st = readJson(statusFile); let state: "idle" | "requested" | "running" | "done" | "failed" = "idle"; let requested: any;
    if (existsSync(reqFile)) { requested = readJson(reqFile); state = "requested"; }
    else if (st?.state === "running") state = Date.parse(st.startedAt ?? "") && now() - Date.parse(st.startedAt) > runStale ? "failed" : "running";
    else if (st?.state === "done" || st?.state === "failed") state = st.state;
    const clean = (v: any, n = 200) => String(v ?? "").slice(0, n);
    return { watcher, state, requestedAt: requested?.at ?? null, last: st ? { id: clean(st.id, 40), state: clean(st.state, 10), step: clean(st.step), from: clean(st.from, 40), to: clean(st.to, 40), startedAt: clean(st.startedAt, 30), finishedAt: clean(st.finishedAt, 30), message: clean(st.message, 300) } : null, log: tail(logFile) };
  };
  const owner = (c: Context) => { const p = principalOf(c); if (p.role !== "owner") throw new HttpError(403, "Only the owner can update this install."); return p; };

  app.get("/api/update/status", async (c) => {
    owner(c); const l = await latest(c.req.query("refresh") === "1"); const p = progress();
    return c.json({ current: { version: opts.version ?? "", commit: known ? current : "", built: opts.built ?? "" }, repo, branch, latest: l, available: !!(l && !l.error && !l.disabled && l.relation === "ahead"), ...p });
  });

  app.post("/api/update/request", async (c) => {
    const p = owner(c); auth.requireRecentAuth(p);
    const prog = progress(); if (prog.state === "requested" || prog.state === "running") throw new HttpError(409, "An update is already in progress.");
    if (!prog.watcher.active) throw new HttpError(409, "The host updater is not running, so nothing would pick this up. Run ./install.sh --enable-updater on the server first.", "no_watcher");
    const id = randomBytes(8).toString("hex"); const tmp = join(opts.dir, `.request.${id}`);
    try { writeFileSync(tmp, JSON.stringify({ id, at: new Date(now()).toISOString(), by: p.username, from: known ? current : null }), { mode: 0o666 }); renameSync(tmp, reqFile); }
    catch { throw new HttpError(500, "The editor cannot write to its update folder. Run ./install.sh --enable-updater on the server to create it."); }
    audit(p.username, "update.request", { id, from: known ? current.slice(0, 7) : null }); return c.json({ ok: true, id });
  });
}
