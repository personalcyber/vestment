import nodemailer from "nodemailer";
import { decrypt, encrypt } from "./crypto.ts";

/** Outgoing mail: the SMTP settings an admin enters in the editor (host, port, security, user, from address; the password is stored encrypted under the KEK). */
export const SMTP_SECURITY = ["tls", "starttls", "none"] as const;
export type SmtpSecurity = (typeof SMTP_SECURITY)[number];
export interface SmtpSettings { host: string; port: number; security: SmtpSecurity; user: string; from: string }
export interface SmtpFull extends SmtpSettings { password: string }
export interface MailMessage { to: string; subject: string; text: string }
/** Sends one message. Tests replace it; the default talks SMTP through nodemailer. */
export type Mailer = (cfg: SmtpFull, msg: MailMessage) => Promise<void>;

export const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
type Kv = { get(k: string): string | undefined; set(k: string, v: string | null): unknown };
/** The install-wide server is `smtp` / `smtp_pass`; a site's own is `smtp:site:<id>` / `smtp_pass:site:<id>` (its password sealed under its own context). */
const cfgKey = (siteId?: string | null) => (siteId ? `smtp:site:${siteId}` : "smtp");
const passKey = (siteId?: string | null) => (siteId ? `smtp_pass:site:${siteId}` : "smtp_pass");
export const smtpAad = (siteId?: string | null) => (siteId ? `smtp:site:${siteId}` : "smtp");
/** What a site does about mail: `inherit` (use the install-wide server), `own` (its own server) or `off` (send nothing for this site). */
export type SiteMailMode = "inherit" | "own" | "off";

const checkSettings = (s: SmtpSettings) => {
  if (!s.host.trim() || /[\s/]/.test(s.host)) throw new Error("Enter the mail server's host name, for example smtp.example.com");
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error("The port must be a number from 1 to 65535");
  if (!SMTP_SECURITY.includes(s.security)) throw new Error("Security must be tls, starttls or none");
  if (!EMAIL_RE.test(s.from)) throw new Error("Enter the address mail is sent from, for example vestment@example.com");
  if (/[\r\n]/.test(s.user)) throw new Error("The user name is not valid");
};

/** The server stored at one scope (install-wide when `siteId` is omitted), password included. Null when none, or when a site is switched off. */
export function readSmtp(kv: Kv, kek: Buffer, siteId?: string | null): SmtpFull | null {
  const raw = kv.get(cfgKey(siteId)); if (!raw) return null;
  try {
    const c = JSON.parse(raw) as SmtpSettings & { mode?: string }; if (c.mode === "off") return null; const p = kv.get(passKey(siteId));
    const { mode: _m, ...rest } = c;
    return { ...rest, password: p ? decrypt(kek, p, smtpAad(siteId)) : "" };
  } catch { return null; }
}
/** What the editor, the REST API and the tools may see: never the password. */
export function smtpView(kv: Kv, kek: Buffer, siteId?: string | null): (SmtpSettings & { hasPassword: boolean }) | null {
  const c = readSmtp(kv, kek, siteId); if (!c) return null; const { password, ...rest } = c; return { ...rest, hasPassword: !!password };
}
/** `password`: undefined keeps the stored one, "" clears it. */
export function writeSmtp(kv: Kv, kek: Buffer, s: SmtpSettings, password?: string, siteId?: string | null): void {
  checkSettings(s);
  kv.set(cfgKey(siteId), JSON.stringify({ host: s.host.trim(), port: s.port, security: s.security, user: s.user, from: s.from }));
  if (password !== undefined) kv.set(passKey(siteId), password ? encrypt(kek, password, smtpAad(siteId)) : null);
}
export function clearSmtp(kv: Kv, siteId?: string | null): void { kv.set(cfgKey(siteId), null); kv.set(passKey(siteId), null); }
/** Per-site only: stop all notification mail for this site, even though an install-wide server exists. */
export function switchSiteMailOff(kv: Kv, siteId: string): void { kv.set(cfgKey(siteId), JSON.stringify({ mode: "off" })); kv.set(passKey(siteId), null); }
export function siteMailMode(kv: Kv, siteId: string): SiteMailMode {
  const raw = kv.get(cfgKey(siteId)); if (!raw) return "inherit";
  try { return (JSON.parse(raw) as { mode?: string }).mode === "off" ? "off" : "own"; } catch { return "inherit"; }
}
/** The server a site's mail goes through: its own, else the install-wide one. `off` / `none` say why nothing can be sent. */
export type Resolved = { kind: "site" | "install"; cfg: SmtpFull } | { kind: "off" } | { kind: "none" };
export function resolveSmtp(kv: Kv, kek: Buffer, siteId?: string | null): Resolved {
  if (siteId) {
    const mode = siteMailMode(kv, siteId); if (mode === "off") return { kind: "off" };
    if (mode === "own") { const cfg = readSmtp(kv, kek, siteId); if (cfg) return { kind: "site", cfg }; }
  }
  const cfg = readSmtp(kv, kek); return cfg ? { kind: "install", cfg } : { kind: "none" };
}

export const smtpMailer: Mailer = async (cfg, msg) => {
  const t = nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure: cfg.security === "tls", requireTLS: cfg.security === "starttls", ignoreTLS: cfg.security === "none",
    auth: cfg.user ? { user: cfg.user, pass: cfg.password } : undefined, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  try { await t.sendMail({ from: cfg.from, to: msg.to, subject: msg.subject, text: msg.text }); } finally { t.close(); }
};
