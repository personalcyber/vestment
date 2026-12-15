import type { Context, Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";
import { DIGEST_CHANNELS, DIGEST_DETAIL, DIGEST_INTERVALS, dueDigestUsers, getDigest, putDigest, runDigest, usesEmail, usesMattermost, usesSlack, type DigestDeps, type DigestResult, type FormInfo } from "./digest.ts";
import { fail } from "./errors.ts";
import { clearMattermost, hasMattermost, mattermostEscape, mattermostView, mattermostWebhookPoster, readMattermost, writeMattermost, type MattermostPoster } from "./mattermost.ts";
import { clearSlack, hasSlack, readSlack, slackEscape, slackView, writeSlack, webhookPoster, type SlackPoster } from "./slack.ts";
import { clearSmtp, readSmtp, resolveSmtp, siteMailMode, smtpView, SMTP_SECURITY, switchSiteMailOff, writeSmtp, EMAIL_RE, type Mailer } from "./mailer.ts";

type Deps = {
  app: Hono; db: DatabaseSync; kek: Buffer; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string;
  audit: (actor: string, action: string, detail?: unknown, outcome?: "ok" | "denied" | "failed") => void; now: () => number;
  kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
  listForms: () => FormInfo[]; publicBase?: string; mailer: Mailer; slackPoster?: SlackPoster; mattermostPoster?: MattermostPoster; sleep?: (ms: number) => Promise<void>;
};

const SmtpIn = z.object({ mode: z.literal("own").optional(), host: z.string().max(253), port: z.number().int(), security: z.enum(SMTP_SECURITY), user: z.string().max(254).default(""), from: z.string().max(254), password: z.string().max(500).optional() }).strict();
const DigestIn = z.object({ enabled: z.boolean().optional(), everyHours: z.number().optional(), recipient: z.string().max(254).optional(), siteIds: z.array(z.string().max(64)).max(500).nullable().optional(), formIds: z.array(z.string().max(64)).max(2000).nullable().optional(), detail: z.enum(DIGEST_DETAIL).optional(), channel: z.enum(DIGEST_CHANNELS).optional() }).strict();
const bad = <T,>(fn: () => T): T => { try { return fn(); } catch (e) { if (e instanceof z.ZodError) fail(400, e.issues[0]?.message ?? "Invalid input"); if ((e as any)?.status) throw e; return fail(400, (e as Error).message); } };

/**
 * Notifications about form submissions: the mail server (admins only) and each user's own digest subscription. Everything the routes do is also
 * returned as `svc`, which the tool registry (assistant, MCP, REST tools) calls, so every surface obeys the same rules.
 */
export function mountDigestRoutes(d: Deps) {
  const { app, db, kek, access, principalOf, actor, audit, now, kvGet, kvSet, listForms, publicBase, mailer } = d; const poster = d.slackPoster ?? webhookPoster, mmPoster = d.mattermostPoster ?? mattermostWebhookPoster;
  const kv = { get: kvGet, set: kvSet };
  const asPrincipal = (userId: string): Principal | null => {
    const u = db.prepare("SELECT id, username, role, status FROM users WHERE id=?").get(userId) as { id: string; username: string; role: "owner" | "admin" | "user"; status: string } | undefined;
    return u && u.status === "active" ? ({ userId: u.id, username: u.username, role: u.role, method: "session" } as unknown as Principal) : null;
  };
  /** Forms this user may read submissions of right now. Forms of themes that are not linked to a site are for owners and admins only. */
  const eligibleForms = (userId: string): FormInfo[] => {
    const p = asPrincipal(userId); if (!p) return [];
    return listForms().filter((f) => (f.siteId ? access.can(p, "submissions.view", f.siteId) : access.isAdmin(p)));
  };
  const siteKnown = (siteId: string) => !!db.prepare("SELECT 1 FROM sites WHERE id=?").get(siteId);
  const siteName = (siteId: string) => (db.prepare("SELECT name FROM sites WHERE id=?").get(siteId) as { name: string } | undefined)?.name ?? "this site";
  /** Sends through the site's own server, else the install-wide one (`siteId` null: the install-wide one). */
  const send = async (to: string, subject: string, text: string, siteId: string | null = null) => {
    const r = resolveSmtp(kv, kek, siteId);
    if (r.kind === "off") throw new Error(`Notification email is switched off for ${siteName(siteId!)}.`);
    if (r.kind === "none") throw new Error(siteId ? `Mail is not set up for ${siteName(siteId)}, and there is no install-wide mail server to fall back to.` : "Mail is not set up yet. An owner or admin can add the mail server in the notification settings.");
    await mailer(r.cfg, { to, subject, text });
  };
  const sendSlack = async (siteId: string, text: string) => {
    const url = readSlack(kv, kek, siteId); if (!url) throw new Error(`Slack is not set up for ${siteName(siteId)}.`);
    await poster(url, text);
  };
  const sendMattermost = async (siteId: string, text: string) => {
    const url = readMattermost(kv, kek, siteId); if (!url) throw new Error(`Mattermost is not set up for ${siteName(siteId)}.`);
    await mmPoster(url, text);
  };
  /** What a site can deliver through right now: email unless the site switched mail off, Slack or Mattermost when it has a webhook. */
  const channels = (siteId: string | null) => ({ email: !siteId || siteMailMode(kv, siteId) !== "off", slack: !!siteId && hasSlack(kv, siteId), mattermost: !!siteId && hasMattermost(kv, siteId) });
  /** Digests skip forms of sites that have none of the channels the subscription asked for. */
  const digestForms = (userId: string) => { const ch = getDigest(db, userId).channel; return eligibleForms(userId).filter((f) => { const a = channels(f.siteId); return (usesEmail(ch) && a.email) || (usesSlack(ch) && a.slack) || (usesMattermost(ch) && a.mattermost); }); };
  const mailReady = () => !!readSmtp(kv, kek) || db.prepare("SELECT id FROM sites").all().some((r) => siteMailMode(kv, (r as { id: string }).id) === "own");
  const slackReady = () => (db.prepare("SELECT id FROM sites").all() as { id: string }[]).some((r) => hasSlack(kv, r.id));
  const mattermostReady = () => (db.prepare("SELECT id FROM sites").all() as { id: string }[]).some((r) => hasMattermost(kv, r.id));
  const deps: DigestDeps = { eligibleForms: digestForms, send, channels, sendSlack, sendMattermost, audit: (action, detail, outcome) => audit("system", action, detail, outcome), editorUrl: () => publicBase ?? null, sleep: d.sleep };
  const running = new Set<string>();
  const guarded = async (userId: string, at: number): Promise<DigestResult | "busy"> => {
    if (running.has(userId)) return "busy"; running.add(userId);
    try { return await runDigest(db, userId, deps, at); } finally { running.delete(userId); }
  };

  const svc = {
    smtpGet: (siteId?: string) => {
      if (!siteId) return smtpView(kv, kek);
      if (!siteKnown(siteId)) return fail(404, "Site not found");
      const mode = siteMailMode(kv, siteId); return { mode, settings: mode === "own" ? smtpView(kv, kek, siteId) : null, installWideConfigured: !!readSmtp(kv, kek) };
    },
    smtpPut: (input: unknown, by: string, siteId?: string) => bad(() => {
      if (siteId && !siteKnown(siteId)) fail(404, "Site not found");
      if (siteId && (input as { mode?: unknown } | null)?.mode === "off") { switchSiteMailOff(kv, siteId); audit(by, "smtp.site.off", { siteId }); return svc.smtpGet(siteId); }
      const b = SmtpIn.parse(input); writeSmtp(kv, kek, { host: b.host, port: b.port, security: b.security, user: b.user, from: b.from }, b.password, siteId);
      audit(by, siteId ? "smtp.site.configured" : "smtp.configured", { ...(siteId ? { siteId } : {}), host: b.host, port: b.port, security: b.security, passwordChanged: b.password !== undefined }); return siteId ? svc.smtpGet(siteId) : smtpView(kv, kek);
    }),
    smtpClear: (by: string, siteId?: string) => { if (siteId && !siteKnown(siteId)) fail(404, "Site not found"); clearSmtp(kv, siteId); audit(by, siteId ? "smtp.site.cleared" : "smtp.cleared", siteId ? { siteId } : {}); return { ok: true }; },
    smtpTest: async (input: unknown, by: string, siteId?: string) => {
      if (siteId && !siteKnown(siteId)) fail(404, "Site not found");
      const to = typeof input === "string" ? input.trim() : ""; if (!EMAIL_RE.test(to)) fail(400, "Enter the address to send the test message to");
      try { await send(to, "Vestment test message", "This is a test message from Vestment. If you can read it, form notifications can be delivered to this address.", siteId ?? null); }
      catch (e) { audit(by, "smtp.test", { ok: false, ...(siteId ? { siteId } : {}) }, "failed"); return fail(502, `The test message could not be sent: ${(e as Error).message}`); }
      audit(by, "smtp.test", { ok: true, ...(siteId ? { siteId } : {}) }); return { ok: true };
    },
    slackGet: (siteId: string) => { if (!siteKnown(siteId)) fail(404, "Site not found"); return slackView(kv, kek, siteId); },
    slackPut: (input: unknown, by: string, siteId: string) => bad(() => {
      if (!siteKnown(siteId)) fail(404, "Site not found");
      const url = (input as { webhookUrl?: unknown } | null)?.webhookUrl; writeSlack(kv, kek, siteId, url);
      audit(by, "slack.site.configured", { siteId }); return slackView(kv, kek, siteId); // never the URL
    }),
    slackClear: (by: string, siteId: string) => { if (!siteKnown(siteId)) fail(404, "Site not found"); clearSlack(kv, siteId); audit(by, "slack.site.cleared", { siteId }); return { ok: true }; },
    slackTest: async (by: string, siteId: string) => {
      if (!siteKnown(siteId)) fail(404, "Site not found");
      try { await sendSlack(siteId, `*Vestment test message*\nThis is a test from Vestment. If you can read it, form digests for ${slackEscape(siteName(siteId))} can be posted to this channel.`); }
      catch (e) { audit(by, "slack.test", { ok: false, siteId }, "failed"); return fail(502, `The test message could not be posted: ${(e as Error).message}`); }
      audit(by, "slack.test", { ok: true, siteId }); return { ok: true };
    },
    mattermostGet: (siteId: string) => { if (!siteKnown(siteId)) fail(404, "Site not found"); return mattermostView(kv, kek, siteId); },
    mattermostPut: (input: unknown, by: string, siteId: string) => bad(() => {
      if (!siteKnown(siteId)) fail(404, "Site not found");
      const url = (input as { webhookUrl?: unknown } | null)?.webhookUrl; writeMattermost(kv, kek, siteId, url);
      audit(by, "mattermost.site.configured", { siteId }); return mattermostView(kv, kek, siteId); // never the URL
    }),
    mattermostClear: (by: string, siteId: string) => { if (!siteKnown(siteId)) fail(404, "Site not found"); clearMattermost(kv, siteId); audit(by, "mattermost.site.cleared", { siteId }); return { ok: true }; },
    mattermostTest: async (by: string, siteId: string) => {
      if (!siteKnown(siteId)) fail(404, "Site not found");
      try { await sendMattermost(siteId, `**Vestment test message**\nThis is a test from Vestment. If you can read it, form digests for ${mattermostEscape(siteName(siteId))} can be posted to this channel.`); }
      catch (e) { audit(by, "mattermost.test", { ok: false, siteId }, "failed"); return fail(502, `The test message could not be posted: ${(e as Error).message}`); }
      audit(by, "mattermost.test", { ok: true, siteId }); return { ok: true };
    },
    digestGet: (p: Principal) => ({
      subscription: getDigest(db, p.userId), forms: eligibleForms(p.userId).map(({ labels, floodAt, ...f }) => ({ ...f, slack: !!f.siteId && hasSlack(kv, f.siteId), mattermost: !!f.siteId && hasMattermost(kv, f.siteId) })), mailReady: mailReady(), slackReady: slackReady(), mattermostReady: mattermostReady(), channels: DIGEST_CHANNELS,
      intervals: DIGEST_INTERVALS, detailLevels: DIGEST_DETAIL, editorUrl: publicBase ?? null,
    }),
    digestPut: (p: Principal, input: unknown, by: string) => bad(() => {
      const b = DigestIn.parse(input); const ok = eligibleForms(p.userId);
      if (b.formIds) for (const id of b.formIds) if (!ok.some((f) => f.formId === id)) fail(400, "One of the chosen forms is not available to you");
      if (b.siteIds) for (const id of b.siteIds) if (!ok.some((f) => f.siteId === id)) fail(400, "One of the chosen sites is not available to you");
      const ch = b.channel ?? getDigest(db, p.userId).channel;
      if (b.enabled && usesEmail(ch) && !mailReady()) fail(400, "Mail is not set up yet. An owner or admin must add the mail server first.");
      if (b.enabled && usesSlack(ch) && !slackReady()) fail(400, "Slack is not set up yet. A site's manager must add a Slack webhook for the site first.");
      if (b.enabled && usesMattermost(ch) && !mattermostReady()) fail(400, "Mattermost is not set up yet. A site's manager must add a Mattermost webhook for the site first.");
      const r = putDigest(db, p.userId, b as any, now());
      audit(by, "digest.configured", { enabled: r.enabled, channel: r.channel, everyHours: r.everyHours, detail: r.detail, sites: r.siteIds?.length ?? "all", forms: r.formIds?.length ?? "all" }); return r;
    }),
    digestSendNow: async (p: Principal) => {
      if (!getDigest(db, p.userId).enabled) fail(400, "Switch the digest on first");
      const result = await guarded(p.userId, now()); return { result, subscription: getDigest(db, p.userId) };
    },
  };

  app.get("/api/settings/smtp", (c) => c.json(svc.smtpGet()));
  app.put("/api/settings/smtp", async (c) => c.json(svc.smtpPut(await c.req.json().catch(() => ({})), actor(c))));
  app.delete("/api/settings/smtp", (c) => c.json(svc.smtpClear(actor(c))));
  app.post("/api/settings/smtp/test", async (c) => c.json(await svc.smtpTest(((await c.req.json().catch(() => ({}))) as { to?: unknown }).to, actor(c))));
  app.get("/api/sites/:id/smtp", (c) => c.json(svc.smtpGet(c.req.param("id"))));
  app.put("/api/sites/:id/smtp", async (c) => c.json(svc.smtpPut(await c.req.json().catch(() => ({})), actor(c), c.req.param("id"))));
  app.delete("/api/sites/:id/smtp", (c) => c.json(svc.smtpClear(actor(c), c.req.param("id"))));
  app.post("/api/sites/:id/smtp/test", async (c) => c.json(await svc.smtpTest(((await c.req.json().catch(() => ({}))) as { to?: unknown }).to, actor(c), c.req.param("id"))));
  app.get("/api/sites/:id/slack", (c) => c.json(svc.slackGet(c.req.param("id"))));
  app.put("/api/sites/:id/slack", async (c) => c.json(svc.slackPut(await c.req.json().catch(() => ({})), actor(c), c.req.param("id"))));
  app.delete("/api/sites/:id/slack", (c) => c.json(svc.slackClear(actor(c), c.req.param("id"))));
  app.post("/api/sites/:id/slack/test", async (c) => c.json(await svc.slackTest(actor(c), c.req.param("id"))));
  app.get("/api/sites/:id/mattermost", (c) => c.json(svc.mattermostGet(c.req.param("id"))));
  app.put("/api/sites/:id/mattermost", async (c) => c.json(svc.mattermostPut(await c.req.json().catch(() => ({})), actor(c), c.req.param("id"))));
  app.delete("/api/sites/:id/mattermost", (c) => c.json(svc.mattermostClear(actor(c), c.req.param("id"))));
  app.post("/api/sites/:id/mattermost/test", async (c) => c.json(await svc.mattermostTest(actor(c), c.req.param("id"))));
  app.get("/api/digest", (c) => c.json(svc.digestGet(principalOf(c))));
  app.put("/api/digest", async (c) => c.json(svc.digestPut(principalOf(c), await c.req.json().catch(() => ({})), actor(c))));
  app.post("/api/digest/send-now", async (c) => c.json(await svc.digestSendNow(principalOf(c))));

  let ticking = false;
  /** Sends every digest that is due. One user's failure never stops the others. */
  const digestTick = async (at: number = now()) => {
    if (ticking) return; ticking = true;
    try { for (const id of dueDigestUsers(db, at)) { try { await guarded(id, at); } catch { /* recorded as a failure by runDigest where it matters */ } } } finally { ticking = false; }
  };
  /** For confirmation emails to waitlist signups: can this site's mail go out, and send one message. */
  const mail = { ready: (siteId: string | null) => { const r = resolveSmtp(kv, kek, siteId); return r.kind === "site" || r.kind === "install"; }, send };
  return { svc, digestTick, mail };
}
