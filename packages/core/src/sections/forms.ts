import { z } from "zod";
import { alignOf } from "./kit.ts";
import { Common, type RenderCtx, type SectionDef } from "./types.ts";
import { wrap, F, btnParts, button, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { fieldNames } from "../forms.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const Field = z.object({
  label: z.string().min(1).max(80),
  type: z.enum(["text", "email", "tel", "date", "time", "number", "textarea", "select", "checkbox"]).default("text"),
  required: z.boolean().default(false),
  placeholder: z.string().max(120).default(""),
  options: z.array(z.string().max(80)).max(20).default([]),
});

function action(ctx: RenderCtx, formId: string) { return `${esc(ctx.formEndpoint ?? "")}/f/${esc(formId)}`; }
const honeypot = `<p class="gb-hp" aria-hidden="true"><label>Leave this field empty<input type="text" name="_hp" tabindex="-1" autocomplete="off"></label></p><input type="hidden" name="_t" value="">`;

function renderFields(fields: z.infer<typeof Field>[], formId: string) {
  const names = fieldNames(fields);
  return fields.map((f, i) => {
    const id = `gb-f-${esc(formId)}-${names[i]}`; const req = f.required ? " required" : ""; const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
    const star = f.required ? ` <span class="gb-req" aria-hidden="true">*</span>` : "";
    if (f.type === "checkbox") return `<div class="gb-field gb-check"><label><input type="checkbox" name="${names[i]}" value="yes"${req}> ${esc(f.label)}${star}</label></div>`;
    const label = `<label for="${id}">${esc(f.label)}${star}</label>`;
    if (f.type === "textarea") return `<div class="gb-field">${label}<textarea id="${id}" name="${names[i]}" rows="5" maxlength="2000"${req}${ph}></textarea></div>`;
    if (f.type === "select") return `<div class="gb-field">${label}<select id="${id}" name="${names[i]}"${req}><option value="">Choose…</option>${f.options.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select></div>`;
    return `<div class="gb-field">${label}<input id="${id}" type="${f.type}" name="${names[i]}" ${f.type === "date" || f.type === "time" || f.type === "number" ? "" : `maxlength="${f.type === "email" ? 254 : 500}"`} autocomplete="${f.type === "email" ? "email" : f.type === "tel" ? "tel" : "off"}"${f.type === "number" ? " min=\"1\" max=\"1000\" step=\"1\" inputmode=\"numeric\"" : ""}${req}${f.type === "date" || f.type === "time" || f.type === "number" ? "" : ph}></div>`;
  }).join("");
}

export const FormFields = z.array(Field);
export const CAPTCHA_PROVIDERS = ["turnstile", "hcaptcha", "selfhosted"] as const;
/** The provider that protects a form, or "" for none. "site" follows the site-wide default; a third-party provider without a public site key shows no widget. */
export function captchaProvider(ctx: RenderCtx, choice: string | undefined): string {
  const p = !choice || choice === "site" ? ctx.captcha?.default ?? "off" : choice;
  if (p === "selfhosted") return p; if ((p === "turnstile" || p === "hcaptcha") && ctx.captcha?.sites[p]) return p; return "";
}
function captchaMarkup(ctx: RenderCtx, choice: string | undefined): string {
  const p = captchaProvider(ctx, choice); if (!p) return "";
  if (p === "selfhosted") return `<p class="gb-captcha gb-captcha-self" data-gb-captcha="selfhosted" data-done="${esc(ctx.t("Verified"))}" role="status"><span class="gb-captcha-text">${esc(ctx.t("Verifying you are human…"))}</span><input type="hidden" name="_cap" value=""></p>`;
  // The provider's script address lives here, not in the theme's script, so a theme without a CAPTCHA never mentions another host.
  const src = p === "turnstile" ? "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" : "https://js.hcaptcha.com/1/api.js?render=explicit";
  return `<div class="gb-captcha" data-gb-captcha="${p}" data-sitekey="${esc(ctx.captcha!.sites[p])}" data-src="${src}"></div>`;
}
export function formMarkup(ctx: RenderCtx, s: { formId: string; submitLabel: string; successMessage: string; redirectUrl: string; submitIcon?: string; submitIconPos?: string; captcha?: string }, fields: z.infer<typeof Field>[]) {
  const redirect = s.redirectUrl ? ` data-redirect="${url(s.redirectUrl)}"` : "";
  return `<form class="gb-form-box" method="post" action="${action(ctx, s.formId)}" data-gb-form data-success="${esc(s.successMessage)}"${redirect}>${honeypot}${renderFields(fields, s.formId)}${captchaMarkup(ctx, s.captcha)}<button class="gb-btn${btnParts(s.submitLabel, s.submitIcon, s.submitIconPos).cls}" type="submit">${btnParts(s.submitLabel, s.submitIcon, s.submitIconPos).inner}</button><p class="gb-form-msg" role="status" aria-live="polite" hidden></p></form>`;
}

/** Per-form safeguards. Every value has a safe default; the server reads them when a visitor posts. */
export const SpamFields = {
  spamChecks: z.enum(["auto", "on", "off"]).default("auto").describe("Automatic spam checks. auto: on for contact-style forms, off for waitlists. Flagged entries go to the spam folder, they are never dropped."),
  minSeconds: z.number().int().min(1).max(30).default(2).describe("Entries sent faster than this many seconds after the page loaded are flagged as spam."),
  maxLinks: z.number().int().min(0).max(20).default(2).describe("Entries with more links than this in their text are flagged as spam."),
  entryCap: z.number().int().min(100).max(100000).default(10000).describe("The most entries this form keeps. When it is full, spam is removed first; otherwise the form stops accepting."),
  notifyFloodAt: z.number().int().min(5).max(1000).default(20).describe("When more new entries than this arrive between two notifications (email, Slack, Mattermost), the notification becomes one summary line with counts and no entry content."),
  captcha: z.enum(["site", "off", "turnstile", "hcaptcha", "selfhosted"]).default("site").describe("CAPTCHA for this form. site: follow the site-wide default (set under Integrations; off unless you choose one). off: none. turnstile / hcaptcha: a third-party challenge (needs its keys under Integrations). selfhosted: a privacy-first proof-of-work challenge served from this editor, with no third-party script."),
  rateLimitPerMinute: z.number().int().min(5).max(600).default(60).describe("The most submissions this form takes per minute from all visitors together."),
};
const FMS_CSS = `.gb-fms-card{padding:1.75rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-fms-plain{--gb-fms:plain}`;
const FormSchema = Common.extend({
  formId: z.string().default(""), title: z.string().default("Get in touch"), titleLevel: lvl.default(2), text: z.string().default("Send us a message and we'll reply within a couple of days."),
  fields: z.array(Field).min(1).max(20).default([{ label: "Name", type: "text", required: true, placeholder: "", options: [] }, { label: "Email", type: "email", required: true, placeholder: "you@example.com", options: [] }, { label: "Message", type: "textarea", required: true, placeholder: "", options: [] }]),
  ...SpamFields, submitLabel: z.string().default("Send message"), submitIcon: IconField, submitIconPos: IconPosField, successMessage: z.string().default("Thanks! Your message has been sent."), redirectUrl: z.string().default(""),
  style: z.enum(["plain", "card"]).default("plain").describe("plain: the form on the page. card: the form inside a card."), align: z.enum(["theme", "start", "center"]).default("theme").describe("Where the title and text sit."),
});
export const form: SectionDef<typeof FormSchema> = {
  type: "form", label: "Form", category: "Conversion", pages: ["*"], needsEndpoint: true, schema: FormSchema,
  render(s, ctx, id) {
    return wrap("form", s, ctx, `<div class="gb-formwrap gb-fms-${s.style} gb-align-${alignOf(s.align, ctx)}"><h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${formMarkup(ctx, s, s.fields)}</div>`, id);
  },
  css: `.gb-formwrap{max-width:36rem;margin-inline:auto}.gb-formwrap .gb-lead{margin-inline:0}.gb-formwrap.gb-align-center .gb-lead{margin-inline:auto}${FMS_CSS}`,
};

const ContactSchema = FormSchema.extend({
  title: z.string().default("Contact us"),
  details: z.array(z.object({ label: z.string().max(60), value: z.string().max(200) })).max(8).default([{ label: "Email", value: "hello@example.com" }, { label: "Phone", value: "+1 555 0100" }, { label: "Address", value: "123 Main Street" }]),
});
export const contact: SectionDef<typeof ContactSchema> = {
  type: "contact", label: "Contact (form + details)", category: "Conversion", pages: ["*"], needsEndpoint: true, schema: ContactSchema,
  render(s, ctx, id) {
    const dl = s.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join("");
    return wrap("contact", s, ctx, `<div class="gb-contact gb-fms-${s.style}"><div><h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<dl class="gb-details">${dl}</dl></div>${formMarkup(ctx, s, s.fields)}</div>`, id);
  },
  css: `${FMS_CSS}.gb-contact{display:grid;grid-template-columns:1fr 1fr;gap:3rem;align-items:start}.gb-contact .gb-lead{margin-inline:0}.gb-details{margin:1.5rem 0 0}.gb-details dt{font-weight:600}.gb-details dd{margin:0 0 .75rem;color:var(--gb-muted)}@media(max-width:720px){.gb-contact{grid-template-columns:1fr;gap:1.5rem}}`,
};

const WaitlistSchema = Common.extend({
  formId: z.string().default(""), variant: z.enum(["hero", "card", "split", "bar"]).default("card"),
  title: z.string().default("Join the waitlist"), titleLevel: lvl.default(2), text: z.string().default("Be the first to know when we launch."),
  askName: z.boolean().default(false), emailPlaceholder: z.string().default("you@example.com"), buttonLabel: z.string().default("Join the waitlist"), buttonIcon: IconField, buttonIconPos: IconPosField,
  successMessage: z.string().default("You're on the list!").describe("Shown on the confirmation page, after the visitor confirms by email."), confirmMessage: z.string().default("Almost done! Check your email and click the link to confirm your signup.").describe("Shown right after signing up: a confirmation email has been sent."), memberLabel: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("waitlist"),
  showCount: z.boolean().default(false), countLabel: z.string().default("people waiting"), showPosition: z.boolean().default(true),
  ...SpamFields, launched: z.boolean().default(false), launchedLabel: z.string().default("Get started"), launchedUrl: z.string().default(""),
});
export const waitlist: SectionDef<typeof WaitlistSchema> = {
  type: "waitlist", label: "Waitlist", category: "Conversion", pages: ["*"], needsEndpoint: true, schema: WaitlistSchema,
  render(s, ctx, id) {
    const head = `<h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}`;
    const fields = [...(s.askName ? [{ label: "Name", type: "text" as const, required: false, placeholder: "Your name", options: [] }] : []), { label: "Email", type: "email" as const, required: true, placeholder: s.emailPlaceholder, options: [] }];
    const form = s.launched
      ? button({ label: s.launchedLabel, url: s.launchedUrl })
      : `${formMarkup(ctx, { formId: s.formId, submitLabel: s.buttonLabel, successMessage: s.successMessage, redirectUrl: "", submitIcon: s.buttonIcon, submitIconPos: s.buttonIconPos, captcha: s.captcha }, fields).replace("<form ", `<form data-waitlist${s.showPosition ? " data-position" : ""} `)}`;
    const count = s.showCount && !s.launched ? `<p class="gb-count" hidden><b data-gb-count data-count-url="${action(ctx, s.formId)}/count">…</b> ${esc(s.countLabel)}</p>` : "";
    return wrap("waitlist", s, ctx, `<div class="gb-wl gb-wl-${s.variant}"><div class="gb-wl-copy">${head}</div><div class="gb-wl-form">${form}${count}</div></div>`, id);
  },
  css: `.gb-wl{text-align:center;max-width:36rem;margin-inline:auto}.gb-wl .gb-lead{margin-inline:auto}.gb-wl-card{background:var(--gb-surface);padding:2.5rem 1.5rem;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-wl-hero{padding:4rem 0;max-width:44rem}.gb-wl-hero .gb-title{font-size:clamp(2rem,5vw,3.25rem)}
.gb-wl-split{max-width:none;display:grid;grid-template-columns:1fr 1fr;gap:3rem;align-items:center;text-align:start}.gb-wl-split .gb-lead{margin-inline:0}.gb-wl-bar{max-width:none;display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between;text-align:start}.gb-wl-bar .gb-title{font-size:1.25rem;margin:0}.gb-wl-bar .gb-lead{margin:0;font-size:1rem}
.gb-wl .gb-form-box{display:flex;flex-direction:column;gap:.75rem}.gb-wl-bar .gb-form-box{flex-direction:row;align-items:flex-end}.gb-count{margin:.75rem 0 0;color:var(--gb-muted)}@media(max-width:720px){.gb-wl-split{grid-template-columns:1fr}.gb-wl-bar .gb-form-box{flex-direction:column;align-items:stretch}}`,
};
