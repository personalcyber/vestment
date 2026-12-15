import { z } from "zod";
import { alignOf } from "./kit.ts";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, IconField, IconPosField } from "./helpers.ts";
import { esc } from "../util.ts";
import { Field, formMarkup, SpamFields } from "./forms.ts";

// ---- Reservation, Appointment, Quote and Callback: form-backed sections. They are requests, not confirmed bookings: the
// ---- site owner replies by email or phone. Submissions are managed in Forms like any other (see apps/server formsRoutes).
const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const f = (label: string, type: z.infer<typeof Field>["type"], required = false, extra: Partial<z.infer<typeof Field>> = {}): z.infer<typeof Field> => ({ label, type, required, placeholder: "", options: [], ...extra });

const Details = z.array(z.object({ label: z.string().max(60), value: z.string().max(200) })).max(8);
const Base = Common.extend({
  formId: z.string().default(""), titleLevel: lvl.default(2), ...SpamFields,
  submitIcon: IconField, submitIconPos: IconPosField, redirectUrl: z.string().default(""),
  style: z.enum(["plain", "card"]).default("card").describe("plain: the form on the page. card: the form inside a card."),
  align: z.enum(["theme", "start", "center"]).default("theme").describe("Where the title and text sit."),
});
const FieldList = z.array(Field).min(1).max(20);

/** One shared shape: heading + text, an optional details list beside the form (or none), then the form. `p` is the section's unique class prefix. */
function build<S extends z.AnyZodObject>(type: string, label: string, p: string, schema: S, narrow: boolean): SectionDef<S> {
  return {
    type, label, category: "Conversion", pages: ["*"], needsEndpoint: true, schema,
    render(s: any, ctx, id) {
      const details: { label: string; value: string }[] = s.details ?? [];
      const head = `<h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>` : ""}`;
      const dl = details.length ? `<dl class="${p}-det">${details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join("")}</dl>` : "";
      const form = formMarkup(ctx, s, s.fields);
      return wrap(type, s, ctx, `<div class="${p} ${p}-${s.style} ${p}-${dl ? "split" : "solo"} gb-align-${alignOf(s.align, ctx)}"><div class="${p}-copy">${head}${dl}</div><div class="${p}-form">${form}</div></div>`, id);
    },
    css: `.${p}{display:grid;gap:2.5rem;align-items:start;margin-inline:auto;max-width:${narrow ? "34rem" : "64rem"}}.${p}-split{grid-template-columns:1fr 1fr}.${p}-solo{grid-template-columns:1fr}.${p} .gb-lead{margin-inline:0}.${p}.gb-align-center .${p}-copy{text-align:center}.${p}.gb-align-center .gb-lead{margin-inline:auto}.${p}-card .${p}-form{padding:1.75rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.${p}-det{margin:1.5rem 0 0}.${p}-det dt{font-weight:600}.${p}-det dd{margin:0 0 .75rem;color:var(--gb-muted)}@media(max-width:720px){.${p}-split{grid-template-columns:1fr}}`,
  };
}

const ReservationSchema = Base.extend({
  title: z.string().default("Reserve a table"), text: z.string().default("Tell us when you'd like to come. We'll confirm your reservation by email or phone."),
  details: Details.default([{ label: "Opening hours", value: "Tue–Sun, 5 pm – 10 pm" }, { label: "Address", value: "123 Main Street" }, { label: "Phone", value: "+1 555 0100" }]),
  fields: FieldList.default([f("Name", "text", true), f("Email", "email", true, { placeholder: "you@example.com" }), f("Phone", "tel", true), f("Date", "date", true), f("Time", "time", true), f("Party size", "select", true, { options: ["1", "2", "3", "4", "5", "6", "7", "8+"] }), f("Notes", "textarea", false, { placeholder: "Allergies, high chair, occasion…" })]),
  submitLabel: z.string().default("Request reservation"), successMessage: z.string().default("Thanks! We've received your request and will confirm shortly."),
});
export const reservation = build("reservation", "Reservation request", "gb-rsv", ReservationSchema, false);

const BookingSchema = Base.extend({
  title: z.string().default("Book an appointment"), text: z.string().default("Choose a service and a time that suits you. We'll get back to you to confirm."),
  details: Details.default([]),
  fields: FieldList.default([f("Name", "text", true), f("Email", "email", true, { placeholder: "you@example.com" }), f("Phone", "tel"), f("Service", "select", true, { options: ["Consultation", "Standard visit", "Extended visit"] }), f("Preferred date", "date", true), f("Preferred time", "time"), f("Message", "textarea")]),
  submitLabel: z.string().default("Request appointment"), successMessage: z.string().default("Thanks! We'll confirm your appointment soon."),
});
export const appointment = build("appointment", "Appointment request", "gb-bkg", BookingSchema, true);

const QuoteSchema = Base.extend({
  title: z.string().default("Request a quote"), text: z.string().default("Tell us about your project and we'll send an estimate within two working days."),
  details: Details.default([]),
  fields: FieldList.default([f("Name", "text", true), f("Email", "email", true, { placeholder: "you@example.com" }), f("Company", "text"), f("Project type", "select", true, { options: ["New project", "Redesign", "Maintenance", "Other"] }), f("Budget", "select", false, { options: ["Under $1,000", "$1,000 – $5,000", "$5,000 – $20,000", "$20,000+"] }), f("Timeline", "select", false, { options: ["As soon as possible", "Within a month", "Within three months", "Flexible"] }), f("Project details", "textarea", true)]),
  submitLabel: z.string().default("Request a quote"), successMessage: z.string().default("Thanks! We'll be in touch with your quote soon."),
});
export const quoteRequest = build("quote-request", "Quote request", "gb-qte", QuoteSchema, true);

const CallbackSchema = Base.extend({
  title: z.string().default("Request a callback"), text: z.string().default("Leave your number and we'll call you back."),
  details: Details.default([]),
  fields: FieldList.default([f("Name", "text", true), f("Phone", "tel", true), f("Best time to call", "select", false, { options: ["Morning", "Afternoon", "Evening"] }), f("Note", "text", false, { placeholder: "What is it about?" })]),
  submitLabel: z.string().default("Call me back"), successMessage: z.string().default("Thanks! We'll call you back."),
});
export const callbackRequest = build("callback-request", "Callback request", "gb-cbk", CallbackSchema, true);

export const BOOKING_SECTIONS = [reservation, appointment, quoteRequest, callbackRequest];
