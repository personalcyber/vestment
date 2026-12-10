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
const KV_CFG = "smtp", KV_PASS = "smtp_pass", AAD = "smtp";
type Kv = { get(k: string): string | undefined; set(k: string, v: string | null): unknown };

export function readSmtp(kv: Kv, kek: Buffer): SmtpFull | null {
  const raw = kv.get(KV_CFG); if (!raw) return null;
  try {
    const c = JSON.parse(raw) as SmtpSettings; const p = kv.get(KV_PASS);
    return { ...c, password: p ? decrypt(kek, p, AAD) : "" };
  } catch { return null; }
}
/** What the editor, the REST API and the tools may see: never the password. */
export function smtpView(kv: Kv, kek: Buffer): (SmtpSettings & { hasPassword: boolean }) | null {
  const c = readSmtp(kv, kek); if (!c) return null; const { password, ...rest } = c; return { ...rest, hasPassword: !!password };
}
/** `password`: undefined keeps the stored one, "" clears it. */
export function writeSmtp(kv: Kv, kek: Buffer, s: SmtpSettings, password?: string): void {
  if (!s.host.trim() || /[\s/]/.test(s.host)) throw new Error("Enter the mail server's host name, for example smtp.example.com");
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error("The port must be a number from 1 to 65535");
  if (!SMTP_SECURITY.includes(s.security)) throw new Error("Security must be tls, starttls or none");
  if (!EMAIL_RE.test(s.from)) throw new Error("Enter the address mail is sent from, for example vestment@example.com");
  if (/[\r\n]/.test(s.user)) throw new Error("The user name is not valid");
  kv.set(KV_CFG, JSON.stringify({ host: s.host.trim(), port: s.port, security: s.security, user: s.user, from: s.from }));
  if (password !== undefined) kv.set(KV_PASS, password ? encrypt(kek, password, AAD) : null);
}
export function clearSmtp(kv: Kv): void { kv.set(KV_CFG, null); kv.set(KV_PASS, null); }

export const smtpMailer: Mailer = async (cfg, msg) => {
  const t = nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure: cfg.security === "tls", requireTLS: cfg.security === "starttls", ignoreTLS: cfg.security === "none",
    auth: cfg.user ? { user: cfg.user, pass: cfg.password } : undefined, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  try { await t.sendMail({ from: cfg.from, to: msg.to, subject: msg.subject, text: msg.text }); } finally { t.close(); }
};
