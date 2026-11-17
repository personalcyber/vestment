import { z } from "zod";
import type { SectionDef } from "./types.ts";
import { esc, url } from "../util.ts";
import { button, IconField, IconPosField } from "./helpers.ts";

const HeaderSchema = z.object({
  logoText: z.string().default(""),
  logoHeight: z.number().min(16).max(96).default(32),
  height: z.enum(["slim", "normal", "tall"]).default("normal"),
  showSearch: z.boolean().default(true),
  showSubscribe: z.boolean().default(true),
  subscribeLabel: z.string().default("Subscribe"), subscribeIcon: IconField, subscribeIconPos: IconPosField,
  sticky: z.boolean().default(true),
  /** left: logo then menu; center: menu | logo | actions; stacked: logo above a centred menu. */
  layout: z.enum(["left", "center", "stacked"]).default("left"),
});
export const header: SectionDef<typeof HeaderSchema> = {
  type: "header", label: "Header", category: "Header", pages: ["*"], global: true,
  schema: HeaderSchema,
  render(s, ctx) {
    const logo = `{{#if @site.logo}}<img class="gb-logo" src="{{@site.logo}}" alt="{{@site.title}}" style="height:${s.logoHeight}px" width="auto" height="${s.logoHeight}">{{else}}<span class="gb-logo-text">${s.logoText ? esc(s.logoText) : "{{@site.title}}"}</span>{{/if}}`;
    const toggle = ctx.design.darkMode === "toggle"
      ? `<button class="gb-icon-btn" type="button" data-gb-theme-toggle aria-label="${esc(ctx.t("Toggle dark mode"))}">◐</button>` : "";
    const search = s.showSearch ? `<button class="gb-icon-btn" type="button" data-ghost-search aria-label="${esc(ctx.t("Search"))}">⌕</button>` : "";
    const sub = s.showSubscribe ? `{{#unless @member}}${button({ label: s.subscribeLabel === "Subscribe" ? ctx.t("Subscribe") : s.subscribeLabel, url: "#/portal/signup", icon: s.subscribeIcon, pos: s.subscribeIconPos, extra: 'data-portal="signup"' })}{{/unless}}` : "";
    return `<header class="gb-header gb-h-${s.height} gb-hl-${s.layout}${s.sticky ? " gb-sticky" : ""}" ${ctx.preview ? 'data-gb-id="header" data-gb-type="header"' : ""}>
<div class="gb-header-inner"><a class="gb-brand" href="{{@site.url}}">${logo}</a>
<button class="gb-menu-btn" type="button" aria-expanded="false" aria-controls="gb-nav" data-gb-menu>☰<span class="gb-sr">Menu</span></button>
<nav id="gb-nav" class="gb-nav" aria-label="Main"><ul>{{#foreach navigation}}<li class="nav-{{slug}}{{#if current}} nav-current{{/if}}"><a href="{{url}}">{{label}}</a></li>{{/foreach}}</ul></nav>
<div class="gb-actions">${search}${toggle}${sub}</div></div></header>`;
  },
  css: `.gb-header{background:var(--gb-bg);border-bottom:1px solid var(--gb-line);z-index:20}.gb-sticky{position:sticky;top:0}
.gb-header-inner{max-width:var(--gb-page);margin:0 auto;padding:0 1.25rem;display:flex;align-items:center;gap:1.5rem}
.gb-hl-left .gb-header-inner{justify-content:flex-start}.gb-hl-center .gb-header-inner{display:grid;grid-template-columns:1fr auto 1fr;gap:1rem}.gb-hl-center .gb-brand{grid-column:2;grid-row:1;justify-self:center}.gb-hl-center .gb-nav{grid-column:1;grid-row:1;margin-inline-start:0;justify-self:start}.gb-hl-center .gb-actions{grid-column:3;grid-row:1;justify-self:end}.gb-hl-center .gb-menu-btn{display:none}
.gb-hl-stacked .gb-header-inner{flex-wrap:wrap;justify-content:center;height:auto!important;padding-block:1rem;row-gap:.5rem}.gb-hl-stacked .gb-brand{flex:1 0 100%;text-align:center}.gb-hl-stacked .gb-nav{margin-inline:0;flex:1 0 100%}.gb-hl-stacked .gb-nav>ul{justify-content:center}.gb-hl-stacked .gb-actions{position:absolute;inset-block-start:1rem;inset-inline-end:1.25rem}.gb-hl-stacked .gb-header-inner{position:relative}
.gb-h-slim .gb-header-inner{height:52px}.gb-h-normal .gb-header-inner{height:68px}.gb-h-tall .gb-header-inner{height:88px}
.gb-brand{font-family:var(--gb-font-h);font-weight:700;text-decoration:none;color:var(--gb-text);font-size:1.2rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.gb-nav{margin-inline-start:auto}.gb-nav ul{display:flex;gap:1.5rem;list-style:none;margin:0;padding:0}
.gb-nav li{position:relative}.gb-has-sub{display:flex;align-items:center;gap:.15rem}.gb-sub-btn{background:none;border:0;color:var(--gb-text);cursor:pointer;padding:.2rem .3rem;font:inherit;line-height:1}
.gb-nav .gb-sub{display:none;position:absolute;top:100%;inset-inline-start:0;flex-direction:column;gap:.1rem;min-width:11rem;margin-top:.4rem;padding:.4rem;background:var(--gb-bg);border:1px solid var(--gb-line);border-radius:var(--gb-radius);box-shadow:var(--gb-shadow);z-index:30}
.gb-nav .gb-sub a{display:block;padding:.4rem .6rem;border-radius:calc(var(--gb-radius)/2)}.gb-nav .gb-sub a:hover{background:var(--gb-surface)}.gb-has-sub.open>.gb-sub{display:flex}.gb-has-sub.open>.gb-sub-btn span:first-child{display:inline-block;transform:rotate(180deg)}
@media(hover:hover) and (min-width:721px){.gb-has-sub:hover>.gb-sub,.gb-has-sub:focus-within>.gb-sub{display:flex}.gb-nohover .gb-has-sub>.gb-sub{display:none}}
.gb-nav a{color:var(--gb-text);text-decoration:none}.gb-nav a:hover,.gb-nav .nav-current a{color:var(--gb-link)}
.gb-actions{display:flex;gap:.5rem;align-items:center}.gb-menu-btn{display:none;margin-inline-start:auto}
.gb-icon-btn,.gb-menu-btn{background:none;border:0;color:var(--gb-text);font-size:1.2rem;cursor:pointer;padding:.4rem;min-width:36px;min-height:36px;border-radius:var(--gb-radius)}
@media(max-width:720px){.gb-header-inner{gap:.5rem;padding:0 .75rem}.gb-brand{flex:1}.gb-menu-btn{display:block;margin-inline-start:0;order:3}.gb-actions{order:2}.gb-actions .gb-btn{padding:.3rem .7rem;font-size:.85rem;white-space:nowrap}.gb-nav{display:none;position:absolute;top:100%;inset-inline:0;background:var(--gb-bg);border-bottom:1px solid var(--gb-line);padding:1rem 1.25rem;margin:0}
.gb-nav.open{display:block}.gb-nav ul{flex-direction:column;gap:.75rem}.gb-nav .gb-sub{position:static;margin:.4rem 0 0;padding:0;padding-inline-start:.75rem;border:0;box-shadow:none;background:none;min-width:0}.gb-has-sub{flex-wrap:wrap}.gb-has-sub>.gb-sub{flex-basis:100%}.gb-actions{margin-inline-start:0}}`,
};

const FooterSchema = z.object({
  text: z.string().default(""),
  showMenu: z.boolean().default(true),
  poweredBy: z.boolean().default(true),
  /** simple: one row; centered: stacked and centred; columns: text, menu and credit in columns; newsletter: a sign-up band above one row. */
  layout: z.enum(["simple", "centered", "columns", "newsletter"]).default("simple"),
  newsletterTitle: z.string().default("Stay in the loop"), newsletterText: z.string().default("New posts, straight to your inbox."), newsletterButton: z.string().default("Subscribe"),
});
export const footer: SectionDef<typeof FooterSchema> = {
  type: "footer", label: "Footer", category: "Footer", pages: ["*"], global: true,
  schema: FooterSchema,
  render(s, ctx, id) {
    const k = esc(id ?? "footer");
    const band = s.layout === "newsletter" ? `<div class="gb-fnews"><div class="gb-fnews-copy"><p class="gb-fnews-title">${esc(s.newsletterTitle)}</p>${s.newsletterText ? `<p class="gb-muted">${esc(s.newsletterText)}</p>` : ""}</div><form class="gb-form gb-fnews-form" data-members-form="subscribe" data-members-label="footer"><label class="gb-sr" for="gb-fe-${k}">Email</label><input id="gb-fe-${k}" data-members-email type="email" required placeholder="you@example.com" autocomplete="email"><button class="gb-btn" type="submit"><span class="gb-idle">${esc(s.newsletterButton)}</span><span class="gb-busy">…</span></button><p class="gb-ok">${esc(ctx.t("Thanks"))}</p><p class="gb-err" data-members-error></p></form></div>` : "";
    return `<footer class="gb-footer gb-fl-${s.layout}" ${ctx.preview ? 'data-gb-id="footer" data-gb-type="footer"' : ""}>${band}<div class="gb-footer-inner">
<p class="gb-footer-text">${s.text ? esc(s.text) : "&copy; {{date format=\"YYYY\"}} {{@site.title}}"}</p>
${s.showMenu ? `<nav aria-label="Footer"><ul>{{#foreach secondary_navigation}}<li><a href="{{url}}">{{label}}</a></li>{{/foreach}}</ul></nav>` : ""}
${s.poweredBy ? `<a class="gb-muted" href="https://ghost.org" target="_blank" rel="noopener">Powered by Ghost</a>` : ""}</div></footer>`;
  },
  css: `.gb-footer{border-top:1px solid var(--gb-line);margin-top:4rem;padding:2rem 0;color:var(--gb-muted)}
.gb-footer-inner{max-width:var(--gb-page);margin:0 auto;padding:0 1.25rem;display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between}
.gb-footer ul{display:flex;gap:1.25rem;list-style:none;margin:0;padding:0}.gb-footer a{color:inherit}.gb-footer-text{margin:0}
.gb-fl-simple .gb-footer-inner,.gb-fl-newsletter .gb-footer-inner{flex-wrap:wrap}.gb-fl-centered .gb-footer-inner{flex-direction:column;justify-content:center;text-align:center}.gb-fl-centered ul{justify-content:center;flex-wrap:wrap}
.gb-fl-columns .gb-footer-inner{display:grid;grid-template-columns:2fr 1fr 1fr;align-items:start;gap:2rem}.gb-fl-columns ul{flex-direction:column;gap:.5rem}.gb-fl-columns .gb-muted{justify-self:end}
.gb-fnews{max-width:var(--gb-page);margin:0 auto 2rem;padding:1.5rem 1.25rem;display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between;border-bottom:1px solid var(--gb-line)}.gb-fnews-title{margin:0;font-family:var(--gb-font-h);font-size:1.3rem;color:var(--gb-text)}.gb-fnews-copy p{margin:.2rem 0 0}.gb-fnews-form{margin:0;flex:1 1 22rem;max-width:30rem}
@media(max-width:720px){.gb-fl-columns .gb-footer-inner{grid-template-columns:1fr}.gb-fl-columns .gb-muted{justify-self:start}}`,
};
export { url };
