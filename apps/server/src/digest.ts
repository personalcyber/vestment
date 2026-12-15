import type { DatabaseSync } from "node:sqlite";
import { EMAIL_RE } from "./mailer.ts";
import { mattermostEscape } from "./mattermost.ts";
import { slackEscape } from "./slack.ts";

/**
 * Form-submission digests: one subscription per user (frequency, which forms, who receives it, how much detail) and a marker per user and form
 * ("everything up to this submission has been reported"). The marker moves only after the mail was accepted by the mail server, so a failed send is
 * retried with the same entries and nothing is reported twice. Sending, access checks and auditing are injected; this file never touches SMTP.
 */
export const DIGEST_INTERVALS = [1, 24, 168] as const;
export const DIGEST_DETAIL = ["counts", "preview", "full"] as const;
export type DigestDetail = (typeof DIGEST_DETAIL)[number];
/** Where a digest goes: the recipient's mailbox, the site's Slack or Mattermost channel, email and Slack (`both`), or all three (`all`). */
export const DIGEST_CHANNELS = ["email", "slack", "mattermost", "both", "all"] as const;
export type DigestChannel = (typeof DIGEST_CHANNELS)[number];
export const usesEmail = (c: DigestChannel) => c === "email" || c === "both" || c === "all";
export const usesSlack = (c: DigestChannel) => c === "slack" || c === "both" || c === "all";
export const usesMattermost = (c: DigestChannel) => c === "mattermost" || c === "all";
export interface DigestSub { userId: string; enabled: boolean; everyHours: number; recipient: string; siteIds: string[] | null; formIds: string[] | null; detail: DigestDetail; channel: DigestChannel; since: number; lastSent: number | null; nextDue: number | null; lastError: string | null; fails: number }
/** A form the user may see submissions of. `labels` maps stored field names to what the visitor saw. */
export interface FormInfo { formId: string; title: string; type: string; siteId: string | null; siteName: string; labels: Record<string, string>; /** More new entries than this in one digest collapse into a summary line (default 20). */ floodAt?: number }
export interface DigestDeps {
  /** The forms this user may read right now (checked at send time, so removed access stops mail). */
  eligibleForms(userId: string): FormInfo[];
  /** Sends through the mail server of `siteId` (its own, else the install-wide one); null for forms of themes that are not linked to a site. */
  send(to: string, subject: string, text: string, siteId: string | null): Promise<void>;
  audit(action: string, detail: Record<string, unknown>, outcome: "ok" | "failed"): void;
  /** Link back to the editor, or null when VESTMENT_PUBLIC_URL is not set. */
  editorUrl(): string | null;
  /** Pause between send attempts (tests pass a no-op). */
  sleep?(ms: number): Promise<void>;
  /** What can be used for a site right now: email unless the site switched mail off, Slack when it has a webhook. Absent: email only. */
  channels?(siteId: string | null): { email: boolean; slack: boolean; mattermost?: boolean };
  /** Posts to the site's Slack webhook. */
  sendSlack?(siteId: string, text: string): Promise<void>;
  /** Posts to the site's Mattermost webhook. */
  sendMattermost?(siteId: string, text: string): Promise<void>;
}
export type DigestResult = "sent" | "empty" | "failed" | "off";

const DEFAULT_FLOOD_AT = 20, BLOCKED_KEEP = 14 * 24 * 3600_000, HOUR = 3600_000, MAX_ENTRIES = 50, PREVIEW_ENTRIES = 3, PREVIEW_FIELDS = 4, PREVIEW_CHARS = 60, FULL_CHARS = 500, RETRY_WAITS = [0, 2000, 8000];
const view = (r: Record<string, any>): DigestSub => ({ userId: r.user_id, enabled: !!r.enabled, everyHours: r.every_hours, recipient: r.recipient, siteIds: r.site_ids ? JSON.parse(r.site_ids) : null, formIds: r.form_ids ? JSON.parse(r.form_ids) : null, detail: r.detail, channel: r.channel ?? "email", since: r.since, lastSent: r.last_sent ?? null, nextDue: r.next_due ?? null, lastError: r.last_error ?? null, fails: r.fails });

export function getDigest(db: DatabaseSync, userId: string): DigestSub {
  const r = db.prepare("SELECT * FROM digest_subs WHERE user_id=?").get(userId) as Record<string, any> | undefined;
  return r ? view(r) : { userId, enabled: false, everyHours: 24, recipient: "", siteIds: null, formIds: null, detail: "preview", channel: "email", since: 0, lastSent: null, nextDue: null, lastError: null, fails: 0 };
}

export type DigestPatch = Partial<{ enabled: boolean; everyHours: number; recipient: string; siteIds: string[] | null; formIds: string[] | null; detail: DigestDetail; channel: DigestChannel }>;
export function putDigest(db: DatabaseSync, userId: string, patch: DigestPatch, at: number): DigestSub {
  if (patch.everyHours !== undefined && !(DIGEST_INTERVALS as readonly number[]).includes(patch.everyHours)) throw new Error("Choose hourly (1), daily (24) or weekly (168)");
  if (patch.detail !== undefined && !DIGEST_DETAIL.includes(patch.detail)) throw new Error("Detail must be counts, preview or full");
  if (patch.channel !== undefined && !DIGEST_CHANNELS.includes(patch.channel)) throw new Error("Channel must be email, slack, mattermost, both or all");
  const cur = getDigest(db, userId); const next = { ...cur, ...patch };
  if (patch.recipient !== undefined) next.recipient = patch.recipient.trim();
  if (next.enabled && usesEmail(next.channel) && !EMAIL_RE.test(next.recipient)) throw new Error("Enter the email address that should receive the digest");
  const turnedOn = next.enabled && !cur.enabled, reschedule = turnedOn || (next.enabled && next.everyHours !== cur.everyHours);
  const since = turnedOn ? at : cur.since; // only what arrives after switching on is reported
  if (turnedOn) db.prepare("DELETE FROM digest_marks WHERE user_id=?").run(userId);
  const nextDue = next.enabled ? (reschedule || cur.nextDue === null ? at + next.everyHours * HOUR : cur.nextDue) : null;
  db.prepare("INSERT INTO digest_subs(user_id,enabled,every_hours,recipient,site_ids,form_ids,detail,channel,since,next_due,last_error,fails) VALUES(?,?,?,?,?,?,?,?,?,?,NULL,0) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled, every_hours=excluded.every_hours, recipient=excluded.recipient, site_ids=excluded.site_ids, form_ids=excluded.form_ids, detail=excluded.detail, channel=excluded.channel, since=excluded.since, next_due=excluded.next_due, last_error=CASE WHEN excluded.enabled=1 THEN digest_subs.last_error ELSE NULL END, fails=CASE WHEN ?=1 THEN 0 ELSE digest_subs.fails END")
    .run(userId, next.enabled ? 1 : 0, next.everyHours, next.recipient, next.siteIds ? JSON.stringify(next.siteIds) : null, next.formIds ? JSON.stringify(next.formIds) : null, next.detail, next.channel, since, nextDue, turnedOn ? 1 : 0);
  return getDigest(db, userId);
}

export function dueDigestUsers(db: DatabaseSync, at: number): string[] {
  return (db.prepare("SELECT user_id FROM digest_subs WHERE enabled=1 AND next_due IS NOT NULL AND next_due<=? ORDER BY next_due").all(at) as { user_id: string }[]).map((r) => r.user_id);
}

const clip = (v: unknown, n: number) => { const s = (typeof v === "string" ? v : JSON.stringify(v ?? "")).replace(/[\u0000-\u001f\u007f]+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
interface Fresh { form: FormInfo; count: number; spam: number; blocked: number; flood: boolean; rows: { id: string; data: Record<string, unknown>; created: number }[]; lastCreated: number; lastId: string }

/** New submissions of one form since the marker (or since the subscription began), oldest first. */
function fresh(db: DatabaseSync, sub: DigestSub, form: FormInfo, take: number, from: number, at: number): Fresh | null {
  const m = db.prepare("SELECT last_created, last_id FROM digest_marks WHERE user_id=? AND form_id=?").get(sub.userId, form.formId) as { last_created: number; last_id: string } | undefined;
  const c = m ? m.last_created : sub.since, id = m ? m.last_id : "";
  // Waitlist signups count once confirmed (at their confirmation time), never while unconfirmed.
  const at_ = "COALESCE(notify_at,created)"; const where = `form_id=? AND status='ok' AND (member_status IS NULL OR member_status<>'unconfirmed') AND (${at_}>? OR (${at_}=? AND id>?))`;
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM submissions WHERE ${where}`).get(form.formId, c, c, id) as { n: number }).n; if (!count) return null;
  const last = db.prepare(`SELECT ${at_} AS created, id FROM submissions WHERE ${where} ORDER BY ${at_} DESC, id DESC LIMIT 1`).get(form.formId, c, c, id) as { created: number; id: string };
  const flood = count > (form.floodAt ?? DEFAULT_FLOOD_AT); // a flood shows counts only: no entry content leaves the server
  // Spam and blocked attempts since the previous digest: counted, never shown.
  const spam = (db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status='spam' AND created>? AND created<=?").get(form.formId, from, at) as { n: number }).n;
  const blocked = (db.prepare("SELECT COALESCE(SUM(n),0) AS n FROM form_blocked_minute WHERE form_id=? AND minute>? AND minute<=?").get(form.formId, Math.floor(from / 60_000), Math.floor(at / 60_000)) as { n: number }).n;
  const rows = flood ? [] : (db.prepare(`SELECT id, data, ${at_} AS created FROM submissions WHERE ${where} ORDER BY ${at_}, id LIMIT ?`).all(form.formId, c, c, id, take) as { id: string; data: string; created: number }[]).map((r) => ({ id: r.id, data: JSON.parse(r.data) as Record<string, unknown>, created: r.created }));
  return { form, count, spam, blocked, flood, rows, lastCreated: last.created, lastId: last.id };
}

export function composeDigest(parts: Fresh[], detail: DigestDetail, editorUrl: string | null, channel: "email" | "slack" | "mattermost" = "email"): { subject: string; text: string } {
  const total = parts.reduce((n, p) => n + p.count, 0);
  const md = channel === "mattermost", e = md ? mattermostEscape : (x: string) => x; // Markdown: visitor and site text is escaped, entries are nested list items
  const lines: string[] = [`${plural(total, "new form submission")} since the last digest.`, ""];
  let budget = MAX_ENTRIES;
  for (const p of parts) {
    const extra = [p.spam ? `${p.spam} flagged as spam` : "", p.blocked ? `${p.blocked} blocked` : ""].filter(Boolean).join(", ");
    const tail = p.flood ? `${extra ? `, ${extra}` : ""}. Many entries arrived at once, so none are shown here: open Vestment to review them` : extra ? ` (${extra})` : "";
    lines.push(md ? `**${e(p.form.title || p.form.type)}** (${e(p.form.siteName)}): ${plural(p.count, "new submission")}${tail}` : `${p.form.title || p.form.type} (${p.form.siteName}): ${plural(p.count, "new submission")}${tail}`);
    if (detail !== "counts" && !p.flood) {
      const show = Math.min(p.rows.length, detail === "preview" ? PREVIEW_ENTRIES : budget, budget);
      for (const r of p.rows.slice(0, show)) {
        const fields = Object.entries(r.data); const shown = detail === "preview" ? fields.slice(0, PREVIEW_FIELDS) : fields;
        lines.push(`${md ? "" : "  "}- ${new Date(r.created).toISOString().replace("T", " ").slice(0, 16)} UTC`);
        for (const [k, v] of shown) lines.push(`${md ? "  - " : "      "}${e(p.form.labels[k] ?? k)}: ${e(clip(v, detail === "preview" ? PREVIEW_CHARS : FULL_CHARS))}`);
        if (shown.length < fields.length) lines.push(`${md ? "  - " : "      "}(${plural(fields.length - shown.length, "more field")})`);
      }
      budget -= show;
      if (p.count > show) lines.push(`${md ? "" : "  "}…and ${p.count - show} more`);
    }
    lines.push("");
  }
  lines.push(editorUrl ? `See everything in Vestment: ${md ? mattermostEscape(editorUrl) : editorUrl}` : "Sign in to Vestment to see everything.", "",
    channel === "slack" || channel === "mattermost" ? `You receive this because a Vestment user switched on form digests for this ${channel === "slack" ? "Slack" : "Mattermost"} channel. Everyone in the channel can read it, and submissions can contain visitors' personal details. Change or stop this under Notifications in Vestment.`
      : "You receive this because you switched on form digests in Vestment. Email is not an encrypted channel: submissions can contain visitors' personal details. Change or stop this under Notifications in Vestment.");
  return { subject: `Vestment: ${plural(total, "new form submission")}`, text: lines.join("\n") };
}

/** Build and send one user's digest if anything is new. The caller guarantees no other run for this user is in flight. */
export async function runDigest(db: DatabaseSync, userId: string, deps: DigestDeps, at: number): Promise<DigestResult> {
  const sub = getDigest(db, userId); if (!sub.enabled) return "off";
  const interval = sub.everyHours * HOUR;
  const allowed = deps.eligibleForms(userId).filter((f) => (!sub.siteIds || (f.siteId !== null && sub.siteIds.includes(f.siteId))) && (!sub.formIds || sub.formIds.includes(f.formId)));
  const take = sub.detail === "counts" ? 0 : sub.detail === "preview" ? PREVIEW_ENTRIES : MAX_ENTRIES;
  const from = sub.lastSent ?? sub.since;
  db.prepare("DELETE FROM form_blocked_minute WHERE minute<?").run(Math.floor((at - BLOCKED_KEEP) / 60_000));
  const parts = allowed.map((f) => fresh(db, sub, f, take, from, at)).filter((x): x is Fresh => !!x);
  const setState = (v: { lastSent?: number; lastError: string | null; fails: number; nextDue: number }) =>
    db.prepare("UPDATE digest_subs SET last_sent=COALESCE(?,last_sent), last_error=?, fails=?, next_due=? WHERE user_id=?").run(v.lastSent ?? null, v.lastError, v.fails, v.nextDue, userId);
  if (!parts.length) { setState({ lastError: sub.lastError, fails: sub.fails, nextDue: at + interval }); return "empty"; }
  // One email per site, so each leaves through that site's own mail server and says which site it is about. A failing server never blocks or repeats another.
  const groups = new Map<string, Fresh[]>(); for (const p of parts) { const k = p.form.siteId ?? ""; groups.set(k, [...(groups.get(k) ?? []), p]); }
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const multiSite = new Set(allowed.map((f) => f.siteId)).size > 1; const errors: string[] = []; let sentAny = false;
  for (const [siteKey, group] of groups) {
    const composed = composeDigest(group, sub.detail, deps.editorUrl()); const siteName = group[0].form.siteName;
    const subject = multiSite ? `${composed.subject} (${siteName})` : composed.subject; // named whenever the digest can cover several sites, so a retry reads like the original
    const av = deps.channels?.(siteKey || null) ?? { email: true, slack: false, mattermost: false };
    const wantEmail = usesEmail(sub.channel) && av.email, wantSlack = usesSlack(sub.channel) && av.slack && !!siteKey && !!deps.sendSlack, wantMm = usesMattermost(sub.channel) && !!av.mattermost && !!siteKey && !!deps.sendMattermost;
    if (!wantEmail && !wantSlack && !wantMm) continue;
    const slackText = `*${slackEscape(subject)}*\n${slackEscape(composeDigest(group, sub.detail, deps.editorUrl(), "slack").text)}`;
    const mmText = wantMm ? `**${mattermostEscape(subject)}**\n${composeDigest(group, sub.detail, deps.editorUrl(), "mattermost").text}` : "";
    let emailDone = !wantEmail, slackDone = !wantSlack, mmDone = !wantMm, err = "";
    for (const wait of RETRY_WAITS) {
      if (wait) await sleep(wait);
      err = "";
      // A channel that already accepted the message is not asked again on a retry.
      if (!emailDone) { try { await deps.send(sub.recipient, subject, composed.text, siteKey || null); emailDone = true; } catch (e) { err = clip((e as Error).message || "The mail server refused the message", 300); } }
      if (!slackDone) { try { await deps.sendSlack!(siteKey, slackText); slackDone = true; } catch (e) { err = clip(`Slack: ${(e as Error).message || "the webhook refused the message"}`, 300); } }
      if (!mmDone) { try { await deps.sendMattermost!(siteKey, mmText); mmDone = true; } catch (e) { err = clip(`Mattermost: ${(e as Error).message || "the webhook refused the message"}`, 300); } }
      if (emailDone && slackDone && mmDone) break;
    }
    if (err) {
      errors.push(multiSite ? `${siteName}: ${err}` : err);
      deps.audit("digest.failed", { userId, siteId: siteKey || null, error: err, attempts: RETRY_WAITS.length, fails: sub.fails + 1 }, "failed"); continue; // retried with the same entries: these markers did not move
    }
    db.exec("BEGIN");
    try { for (const p of group) db.prepare("INSERT INTO digest_marks(user_id,form_id,last_created,last_id) VALUES(?,?,?,?) ON CONFLICT(user_id,form_id) DO UPDATE SET last_created=excluded.last_created, last_id=excluded.last_id").run(userId, p.form.formId, p.lastCreated, p.lastId); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
    sentAny = true; deps.audit("digest.sent", { userId, siteId: siteKey || null, forms: group.length, submissions: group.reduce((n, p) => n + p.count, 0), detail: sub.detail, email: wantEmail, slack: wantSlack, mattermost: wantMm }, "ok"); // never the recipient or the content
  }
  if (errors.length) {
    const fails = sub.fails + 1; const backoff = Math.min(interval, 15 * 60_000 * 2 ** Math.min(fails - 1, 6));
    setState({ lastSent: sentAny ? at : undefined, lastError: errors.join("; "), fails, nextDue: at + backoff }); return "failed";
  }
  setState({ lastSent: at, lastError: null, fails: 0, nextDue: at + interval });
  return "sent";
}
