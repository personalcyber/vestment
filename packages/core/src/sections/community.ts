import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { DateStr, fmt, head, initials, lvl, CardImg, ciClass, HeadAlign, alignOf } from "./kit.ts";

const avatar = (ctx: any, src: string, name: string, cls: string) => (src ? `<img class="${cls}" src="${ctx.img(src)}" alt="" width="64" height="64" loading="lazy">` : `<span class="${cls} gb-ph" aria-hidden="true">${esc(initials(name))}</span>`);
const AV_CSS = `.gb-ph{display:inline-grid;place-items:center;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}`;

// ---- Member spotlight ----
const MemberSchema = Common.extend({
  title: z.string().default("Meet our members"), titleLevel: lvl.default(2), headAlign: HeadAlign, cardImage: CardImg,
  items: z.array(z.object({ photo: z.string().default(""), name: z.string(), role: z.string().max(80).default(""), quote: z.string().max(300).default(""), link: z.string().default("") })).min(1).max(12)
    .default([{ photo: "", name: "Jo Martin", role: "Member since 2021", quote: "I found my people here.", link: "" }, { photo: "", name: "Kai Chen", role: "Volunteer", quote: "Come for the events, stay for the friends.", link: "" }]),
});
export const memberSpotlight: SectionDef<typeof MemberSchema> = {
  type: "member-spotlight", label: "Member spotlight", category: "Community", pages: ["*"], schema: MemberSchema,
  render(s, ctx, id) {
    const li = s.items.map((m) => `<li class="gb-card gb-mem">${avatar(ctx, m.photo, m.name, "gb-mem-img")}<p class="gb-mem-name"><b>${m.link ? `<a href="${url(m.link)}">${esc(m.name)}</a>` : esc(m.name)}</b>${m.role ? `<br><span class="gb-muted">${esc(m.role)}</span>` : ""}</p>${m.quote ? `<blockquote class="gb-mem-quote">${esc(m.quote)}</blockquote>` : ""}</li>`).join("");
    return wrap("member-spotlight", s, ctx, `${head(s, ctx)}<ul class="gb-mems ${ciClass(s, ctx)}">${li}</ul>`, id);
  },
  css: `${AV_CSS}.gb-mems{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-mem{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.5rem}.gb-mem-img{width:72px;height:72px;border-radius:50%;object-fit:cover;font-size:1.4rem}.gb-mem-name{margin:0}.gb-mem-name a{color:var(--gb-text);text-decoration:none}.gb-mem-quote{margin:0;font-style:italic}`,
};

// ---- Guidelines / code of conduct ----
const GuideSchema = Common.extend({
  title: z.string().default("Community guidelines"), titleLevel: lvl.default(2), headAlign: HeadAlign, intro: z.string().default("A few simple rules keep this a good place for everyone."),
  items: z.array(z.object({ title: z.string(), text: z.string().default("") })).min(1).max(15)
    .default([{ title: "Be kind", text: "Treat everyone with respect, especially when you disagree." }, { title: "Stay on topic", text: "Keep discussions relevant to the group." }, { title: "No spam", text: "Self-promotion needs a moderator's okay first." }]),
});
export const guidelines: SectionDef<typeof GuideSchema> = {
  type: "guidelines", label: "Guidelines", category: "Community", pages: ["*"], schema: GuideSchema,
  render(s, ctx, id) {
    return wrap("guidelines", s, ctx, `${head(s, ctx)}${s.intro ? `<p class="gb-lead gb-align-${alignOf(s.headAlign, ctx)}"${F(ctx, "intro")}>${esc(s.intro)}</p>` : ""}<ol class="gb-gdl">${s.items.map((i) => `<li><b>${esc(i.title)}</b>${i.text ? `<span class="gb-muted">${esc(i.text)}</span>` : ""}</li>`).join("")}</ol>`, id);
  },
  css: `.gb-gdl{counter-reset:g;list-style:none;margin:1.5rem auto 0;padding:0;max-width:44rem;display:grid;gap:1rem}.gb-gdl li{counter-increment:g;display:grid;grid-template-columns:2.25rem 1fr;column-gap:1rem;padding:1rem 1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-gdl li::before{content:counter(g);grid-row:span 2;display:grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:50%;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}`,
};

// ---- Join channels ----
const ChannelsSchema = Common.extend({
  title: z.string().default("Join the conversation"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ name: z.string(), text: z.string().max(200).default(""), url: z.string().default(""), label: z.string().max(30).default("Join"), icon: IconField, iconPos: IconPosField })).min(1).max(8)
    .default([{ name: "Discord", text: "Chat with members day to day.", url: "", label: "Join" }, { name: "Forum", text: "Longer discussions and Q&A.", url: "", label: "Visit" }, { name: "Mailing list", text: "A monthly roundup.", url: "", label: "Subscribe" }]),
});
export const joinChannels: SectionDef<typeof ChannelsSchema> = {
  type: "join-channels", label: "Ways to join", category: "Community", pages: ["*"], schema: ChannelsSchema,
  render(s, ctx, id) {
    const li = s.items.map((c) => `<li class="gb-card gb-chn"><span class="gb-chn-badge gb-ph" aria-hidden="true">${esc(initials(c.name))}</span><h3 class="gb-chn-name">${esc(c.name)}</h3>${c.text ? `<p class="gb-muted">${esc(c.text)}</p>` : ""}${c.url ? `${button({ label: c.label, url: c.url, ghost: true, icon: c.icon, pos: c.iconPos, extra: 'rel="noopener"' })}` : ""}</li>`).join("");
    return wrap("join-channels", s, ctx, `${head(s, ctx)}<ul class="gb-chns">${li}</ul>`, id);
  },
  css: `${AV_CSS}.gb-chns{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-chn{display:flex;flex-direction:column;align-items:flex-start;gap:.5rem}.gb-chn-badge{width:2.75rem;height:2.75rem;border-radius:var(--gb-radius)}.gb-chn-name{margin:0}.gb-chn p{margin:0;flex:1}`,
};

// ---- Testimonial wall ----
const WallSchema = Common.extend({
  title: z.string().default("Kind words"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ quote: z.string().max(400), name: z.string().max(80).default("") })).min(2).max(24)
    .default([{ quote: "The warmest corner of the internet.", name: "Jo" }, { quote: "I've learned more here than from any course, and met some great people along the way.", name: "Kai" }, { quote: "Always someone willing to help.", name: "Sam" }, { quote: "Showed up nervous, left with three new friends.", name: "Priya" }]),
});
export const testimonialWall: SectionDef<typeof WallSchema> = {
  type: "testimonial-wall", label: "Testimonial wall", category: "Community", pages: ["*"], schema: WallSchema,
  render(s, ctx, id) {
    return wrap("testimonial-wall", s, ctx, `${head(s, ctx)}<ul class="gb-wall">${s.items.map((i) => `<li class="gb-card gb-wall-i"><blockquote>${esc(i.quote)}</blockquote>${i.name ? `<p class="gb-muted">— ${esc(i.name)}</p>` : ""}</li>`).join("")}</ul>`, id);
  },
  css: `.gb-wall{list-style:none;margin:0;padding:0;columns:16rem 3;column-gap:1.25rem}.gb-wall-i{break-inside:avoid;margin:0 0 1.25rem}.gb-wall-i blockquote{margin:0 0 .5rem}.gb-wall-i p{margin:0}`,
};

// ---- Contributors ----
const ContribSchema = Common.extend({
  title: z.string().default("Thank you to our contributors"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ avatar: z.string().default(""), name: z.string(), role: z.string().max(60).default(""), link: z.string().default("") })).min(1).max(48)
    .default([{ avatar: "", name: "Alex Rivera", role: "Organiser", link: "" }, { avatar: "", name: "Sam Lee", role: "Design", link: "" }, { avatar: "", name: "Priya N.", role: "Writing", link: "" }, { avatar: "", name: "Jo Martin", role: "Events", link: "" }]),
});
export const contributors: SectionDef<typeof ContribSchema> = {
  type: "contributors", label: "Contributors", category: "Community", pages: ["*"], schema: ContribSchema,
  render(s, ctx, id) {
    const li = s.items.map((c) => { const inner = `${avatar(ctx, c.avatar, c.name, "gb-ct-img")}<span class="gb-ct-name">${esc(c.name)}</span>${c.role ? `<span class="gb-muted gb-ct-role">${esc(c.role)}</span>` : ""}`; return `<li class="gb-ct">${c.link ? `<a href="${url(c.link)}">${inner}</a>` : inner}</li>`; }).join("");
    return wrap("contributors", s, ctx, `${head(s, ctx)}<ul class="gb-cts">${li}</ul>`, id);
  },
  css: `${AV_CSS}.gb-cts{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(7rem,9rem));justify-content:center}.gb-ct,.gb-ct a{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.2rem;color:var(--gb-text);text-decoration:none}.gb-ct-img{width:56px;height:56px;border-radius:50%;object-fit:cover}.gb-ct-name{font-weight:600;font-size:.9rem}.gb-ct-role{font-size:.8rem}`,
};

// ---- Announcements ----
const AnnSchema = Common.extend({
  title: z.string().default("Announcements"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ date: DateStr, title: z.string(), text: z.string().max(400).default(""), level: z.enum(["info", "new", "important"]).default("info"), url: z.string().default("") })).min(1).max(15)
    .default([{ date: "2027-02-01", title: "Spring programme announced", text: "Browse the new season of events.", level: "new", url: "" }, { date: "2027-01-12", title: "Hall closed for repairs", text: "Meetings move online until further notice.", level: "important", url: "" }]),
});
export const announcements: SectionDef<typeof AnnSchema> = {
  type: "announcements", label: "Announcements", category: "Community", pages: ["*"], schema: AnnSchema,
  render(s, ctx, id) {
    const li = [...s.items].sort((a, b) => b.date.localeCompare(a.date)).map((a) => `<li class="gb-an gb-an-${a.level}"><p class="gb-meta"><time datetime="${esc(a.date)}">${esc(fmt(a.date, { month: "long", day: "numeric", year: "numeric" }))}</time>${a.level === "new" ? ` <span class="gb-badge">${esc(ctx.t("New"))}</span>` : a.level === "important" ? ` <span class="gb-badge gb-badge-warn">${esc(ctx.t("Important"))}</span>` : ""}</p><h3 class="gb-an-title">${a.url ? `<a href="${url(a.url)}">${esc(a.title)}</a>` : esc(a.title)}</h3>${a.text ? `<p>${esc(a.text)}</p>` : ""}</li>`).join("");
    return wrap("announcements", s, ctx, `${head(s, ctx)}<ul class="gb-ans">${li}</ul>`, id);
  },
  css: `.gb-ans{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:1rem}.gb-an{padding:1rem 1.25rem;border:1px solid var(--gb-line);border-inline-start:4px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-an-info{border-inline-start-color:var(--gb-line)}.gb-an-new{border-inline-start-color:var(--gb-brand)}.gb-an-important{border-inline-start-color:var(--gb-bad)}.gb-an p{margin:.2rem 0}.gb-an-title{margin:.2rem 0;font-size:1.1rem}.gb-an-title a{color:var(--gb-text);text-decoration:none}.gb-an-title a:hover{color:var(--gb-link)}.gb-badge-warn{background:#b91c1c;color:#fff}`,
};

// ---- Volunteer roles ----
const VolSchema = Common.extend({
  title: z.string().default("Help us out"), titleLevel: lvl.default(2), headAlign: HeadAlign, applyLabel: z.string().default("Apply"), applyIcon: IconField, applyIconPos: IconPosField,
  items: z.array(z.object({ title: z.string(), commitment: z.string().max(60).default(""), text: z.string().max(300).default(""), url: z.string().default("") })).min(1).max(15)
    .default([{ title: "Event helper", commitment: "2 hours / month", text: "Set up, welcome people, tidy away.", url: "" }, { title: "Newsletter editor", commitment: "4 hours / month", text: "Collect news and write the monthly roundup.", url: "" }]),
});
export const volunteerRoles: SectionDef<typeof VolSchema> = {
  type: "volunteer-roles", label: "Open roles", category: "Community", pages: ["*"], schema: VolSchema,
  render(s, ctx, id) {
    const li = s.items.map((r) => `<li class="gb-vr"><div class="gb-vr-body"><h3 class="gb-vr-title">${esc(r.title)}</h3>${r.commitment ? `<p class="gb-meta">${esc(r.commitment)}</p>` : ""}${r.text ? `<p>${esc(r.text)}</p>` : ""}</div>${r.url ? `${button({ label: s.applyLabel, url: r.url, ghost: true, icon: s.applyIcon, pos: s.applyIconPos })}` : ""}</li>`).join("");
    return wrap("volunteer-roles", s, ctx, `${head(s, ctx)}<ul class="gb-vrs">${li}</ul>`, id);
  },
  css: `.gb-vrs{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:1rem}.gb-vr{display:flex;gap:1rem;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-vr-body{min-width:0}.gb-vr-title{margin:0 0 .2rem;font-size:1.1rem}.gb-vr p{margin:.2rem 0}@media(max-width:720px){.gb-vr{flex-direction:column;align-items:flex-start}}`,
};

export const COMMUNITY_SECTIONS = [memberSpotlight, guidelines, joinChannels, testimonialWall, contributors, announcements, volunteerRoles];
