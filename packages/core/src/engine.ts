import { usesRecommendations } from "./recommendations.ts";
import { CALC_BODY } from "./calc.ts";
import { PAGE_TEMPLATE, PAGE_TYPES, DEFAULT_STRINGS, isCustomPage, type PageType, type Theme, type Section, type DesignSystem } from "./model.ts";
import { getDef, defaultsFor } from "./registry.ts";
import type { RenderCtx } from "./sections/types.ts";
import { baseCss, tokensCss } from "./css.ts";
import { onBrandColor } from "./contrast.ts";
import { esc, url } from "./util.ts";
import { imageInfo } from "./imgsize.ts";
import { transformSync } from "esbuild";

export type Files = Map<string, string | Uint8Array>;
export interface AssetInfo { bytes: Uint8Array; ext: string; credit?: string }
export interface BuildOptions {
  /** Resolve an asset:<hash>.<ext> reference. Return undefined if missing. */
  assets?: (file: string) => AssetInfo | undefined;
  preview?: boolean;
  /** Public base URL of this editor, used by forms/waitlists on the deployed site. "" = same origin (preview). */
  formEndpoint?: string;
  /** Author email for package.json (required by Ghost's validator). */
  authorEmail?: string;
  /** Minify the theme's CSS and JavaScript (deploys and exports). Off by default so previews and tests stay readable. */
  minify?: boolean;
  /** Address of the linked Ghost site (fills %SITE_URL% in robots.txt). */
  siteUrl?: string;
}
export interface BuildResult { files: Files; warnings: string[] }

/** BreadcrumbList structured data for posts, pages and tag/author pages (FR-SEO-08). Text is HTML-escaped by Handlebars, which is safe inside a script tag. */
function breadcrumbLd(p: PageType): string {
  const item = (pos: string, name: string, href: string) => `{"@type":"ListItem","position":${pos},"name":"${name}","item":"${href}"}`;
  const home = item("1", "{{@site.title}}", "{{@site.url}}"); const abs = `{{url absolute="true"}}`;
  const wrap = (inner: string) => `\n<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[${inner}]}</script>`;
  if (p === "post") return `{{#post}}${wrap(`${home}{{#if primary_tag}}{{#primary_tag}}{{#match visibility "internal"}}{{else}},${item("2", "{{name}}", abs)}{{/match}}{{/primary_tag}}{{/if}},${item("{{#if primary_tag}}{{#primary_tag}}{{#match visibility \"internal\"}}2{{else}}3{{/match}}{{/primary_tag}}{{else}}2{{/if}}", "{{title}}", abs)}`)}{{/post}}`;
  if (p === "page") return `{{#post}}${wrap(`${home},${item("2", "{{title}}", abs)}`)}{{/post}}`;
  if (p === "tag") return `{{#tag}}${wrap(`${home},${item("2", "{{name}}", abs)}`)}{{/tag}}`;
  if (p === "author") return `{{#author}}${wrap(`${home},${item("2", "{{name}}", abs)}`)}{{/author}}`;
  return "";
}

/** Consent Mode v2: everything non-essential starts denied, BEFORE any analytics tag in Ghost\'s code injection can run. */
const CONSENT_DEFAULT = `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("consent","default",{ad_storage:"denied",analytics_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",wait_for_update:500});</script>`;
function consentHtml(d: DesignSystem): string {
  const c = d.consent; if (!c.enabled) return "";
  const policy = c.policyLabel && c.policyUrl ? ` <a href="${url(c.policyUrl)}">${esc(c.policyLabel)}</a>` : "";
  return `<div class="gb-consent" data-gb-consent role="dialog" aria-live="polite" aria-label="${esc(c.settingsLabel)}" hidden><p class="gb-consent-text">${esc(c.text)}${policy}</p><div class="gb-consent-actions"><button class="gb-btn gb-btn-ghost" type="button" data-gb-consent-reject>${esc(c.reject)}</button><button class="gb-btn" type="button" data-gb-consent-accept>${esc(c.accept)}</button></div></div>\n<button class="gb-consent-open" type="button" data-gb-consent-open hidden>${esc(c.settingsLabel)}</button>\n`;
}

/** Minify with esbuild. If it ever refuses (a CSS feature it doesn't know), ship the readable original rather than break the theme. */
let jsMin: string | undefined;
function minifyJs(src: string, warnings: string[]): string {
  if (jsMin === undefined) { try { jsMin = transformSync(src, { loader: "js", minify: true, target: "es2018", legalComments: "none" }).code; } catch (e) { warnings.push(`JavaScript was not minified: ${(e as Error).message.split("\n")[0]}`); jsMin = src; } }
  return jsMin;
}
function minifyCss(src: string, warnings: string[]): string {
  try { return transformSync(src, { loader: "css", minify: true, target: "esnext", legalComments: "none" }).code; }
  catch (e) { warnings.push(`CSS was not minified: ${(e as Error).message.split("\n")[0]}`); return src; }
}

const ASSET_RE = /^asset:([a-f0-9]{8,64}\.[a-z0-9]{2,5})$/;

function renderSections(theme: Theme, list: Section[], ctx: RenderCtx): { html: string; css: Set<string>; usesPost: boolean } {
  const css = new Set<string>(); let html = ""; let usesPost = false;
  for (const s of list) {
    const def = getDef(s.type);
    const settings = def.schema.parse(s.settings);
    const out = def.render(settings, ctx, s.id);
    if (out.includes("{{#post}}")) usesPost = true;
    html += out + "\n"; if (def.css) css.add(def.css);
  }
  return { html, css, usesPost };
}

export function buildTheme(theme: Theme, opts: BuildOptions = {}): BuildResult {
  const files: Files = new Map(); const warnings: string[] = [];
  const usedAssets = new Set<string>();
  const strings = { ...DEFAULT_STRINGS, ...theme.strings };
  const ctx: RenderCtx = {
    design: theme.design, preview: !!opts.preview, page: "home", formEndpoint: opts.formEndpoint ?? (opts.preview ? "" : undefined),
    t: (k) => strings[k] || k,
    credit(ref) {
      if (!theme.design.showCredits) return "";
      const m = ASSET_RE.exec(String(ref ?? "")); return (m && opts.assets?.(m[1])?.credit) || "";
    },
    dims(ref) {
      const m = ASSET_RE.exec(String(ref ?? "")); if (!m) return undefined;
      const a = opts.assets?.(m[1]); const info = a ? imageInfo(a.bytes) : undefined;
      return info && info.width > 0 && info.height > 0 ? { w: info.width, h: info.height } : undefined;
    },
    img(ref) {
      const r = String(ref ?? "");
      const m = ASSET_RE.exec(r);
      if (m) { usedAssets.add(m[1]); return `{{asset "images/${m[1]}"}}`; }
      if (/^https?:\/\//i.test(r) || r.startsWith("/") || r.startsWith("data:image/")) return esc(r);
      return "";
    },
  };

  if (ctx.formEndpoint === undefined) {
    const used = [theme.header, theme.footer, ...Object.values(theme.pages).flat()].some((s) => getDef(s.type).needsEndpoint);
    if (used) warnings.push("This theme has a form or waitlist, but the editor has no public URL configured (set GHOSTBUILDER_PUBLIC_URL). Submissions from the deployed site cannot reach the editor until it is set.");
  }
  const cssParts = new Set<string>();
  const addCss = (set: Iterable<string>) => { for (const c of set) cssParts.add(c); };
  const chrome = (s: Section) => { const d = getDef(s.type); addCss(d.css ? [d.css] : []); return d.render(d.schema.parse(s.settings), ctx, s.id); };
  const headerHtml = chrome(theme.header);
  const footerHtml = chrome(theme.footer);

  /** The sections a page renders. With a shared archive design, tag/author pages use the Blog layout under their own header. */
  const sectionsFor = (p: PageType): Section[] => {
    if (theme.archive !== "shared" || (p !== "tag" && p !== "author")) return theme.pages[p];
    const header = theme.pages[p].find((s) => s.type === "archive-header") ?? { id: `shared-${p}`, type: "archive-header", settings: defaultsFor("archive-header") };
    const body = theme.pages.posts.filter((s) => { const d = getDef(s.type); return !d.global && s.type !== "archive-header" && (d.pages.includes("*") || d.pages.includes(p)); });
    return [header, ...body];
  };
  const bodyClass = (p: PageType) => p;
  /** The picture behind a page (a fixed or scrolling layer, decorative), put in front of the page's sections. */
  const pageBg = (key: string, c: RenderCtx): string => {
    const b = theme.pageBackgrounds[key]; if (!b) return ""; const src = c.img(b.image); if (!src) return ""; const dm = c.dims(b.image);
    return `<div class="gb-pagebg gb-pagebg-${b.effect} gb-pagebg-${b.tone}" style="--gb-ov:${b.overlay / 100};--gb-op:${b.position}" aria-hidden="true"><img class="gb-pagebg-img" src="${src}" alt="" width="${dm?.w ?? 1600}" height="${dm?.h ?? 900}" decoding="async"><div class="gb-pagebg-shade"></div></div>`;
  };
  for (const p of PAGE_TYPES) {
    const pctx: RenderCtx = { ...ctx, page: p };
    let { html, css, usesPost } = renderSections(theme, sectionsFor(p), pctx); html = pageBg(p, pctx) + html;
    if ((p === "post" || p === "page") && !usesPost) {
      // Ghost requires a {{#post}} block in post/page templates (NFR-03). An empty one satisfies it and shows nothing: the body appears only where a Post content section is added.
      html += "{{#post}}{{/post}}";
      warnings.push(`${p}: no Post content section, so the ${p === "post" ? "post" : "page"} body is not shown. Add a Post content section to show it.`);
    }
    addCss(css);
    const beacon = p === "error" && !opts.preview && ctx.formEndpoint ? `\n<script>try{if({{statusCode}}===404&&navigator.sendBeacon)navigator.sendBeacon("${ctx.formEndpoint.replace(/[^\w:/.\-]/g, "")}/e/missing",new Blob([JSON.stringify({path:location.pathname,ref:document.referrer})],{type:"text/plain"}))}catch(e){}</script>` : "";
    files.set(PAGE_TEMPLATE[p], `{{!< default}}\n${html}${theme.design.seo.breadcrumbs ? breadcrumbLd(p) : ""}${beacon}`);
    const dead = (html.match(/<a\b[^>]*\bhref="#"[^>]*>/g) ?? []).length;
    if (dead) warnings.push(`${p}: ${dead} link${dead === 1 ? " still points" : "s still point"} at "#" (a placeholder). Give ${dead === 1 ? "it" : "each"} an address before deploying.`);
    void bodyClass;
  }
  // Custom page templates (custom-<slug>.hbs): pickable per page or post in Ghost's editor, each with its own sections and optionally its own accent colour.
  for (const key of Object.keys(theme.pages).filter(isCustomPage)) {
    const slug = key.slice(7); const meta = theme.customTemplates[slug]; const pctx: RenderCtx = { ...ctx, page: "page" };
    let { html, css, usesPost } = renderSections(theme, theme.pages[key as "home"], pctx); html = pageBg(key, pctx) + html;
    if (!usesPost) { html += "{{#post}}{{/post}}"; warnings.push(`Template “${meta?.name ?? slug}”: no Post content section, so the page body is not shown. Add a Post content section to show it.`); }
    addCss(css);
    // An accent of its own: re-point the colour tokens for this page only (the white/black button text is chosen the same way the theme does).
    const brandStyle = meta?.brand ? `<style>:root{--gb-brand:${meta.brand};--gb-on-brand:${onBrandColor(meta.brand)}}</style>\n` : "";
    files.set(`custom-${slug}.hbs`, `{{!< default}}\n${brandStyle}${html}${theme.design.seo.breadcrumbs ? breadcrumbLd("page") : ""}`);
    const dead = (html.match(/<a\b[^>]*\bhref="#"[^>]*>/g) ?? []).length; if (dead) warnings.push(`Template “${meta?.name ?? slug}”: ${dead} link${dead === 1 ? " still points" : "s still point"} at "#" (a placeholder).`);
  }

  const design = theme.design;
  const lang = `{{#if @site.locale}}{{@site.locale}}{{else}}en{{/if}}`;
  const boot = design.darkMode === "off" || opts.preview ? "" : `<script>(function(){try{var t=localStorage.getItem("gb-theme");if(t)document.documentElement.setAttribute("data-theme",t)}catch(e){}})()</script>`;
  files.set("default.hbs", `<!DOCTYPE html>
<html lang="${lang}" dir="${design.rtl ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{meta_title}}</title>
${boot}
<link rel="stylesheet" href="{{asset "css/screen.css"}}">
{{ghost_head}}
${design.headCode}
</head>
<body class="{{body_class}}" data-s-copy="${esc(ctx.t("Copy"))}" data-s-copied="${esc(ctx.t("Copied"))}" data-s-more="${esc(ctx.t("Load more"))}" data-s-close="${esc(ctx.t("Close"))}" data-s-prev="${esc(ctx.t("Previous"))}" data-s-next="${esc(ctx.t("Next"))}" data-s-viewer="${esc(ctx.t("Image viewer"))}" data-s-submenu="${esc(ctx.t("Show submenu"))}">
${headerHtml}
<main class="gb-main">
{{{body}}}
</main>
${footerHtml}
${consentHtml(design)}<script src="{{asset "js/main.js"}}" defer></script>
{{ghost_foot}}
${design.footCode}
</body>
</html>
`);

  // Uploaded fonts ship inside the theme (no third-party requests) and are referenced relative to screen.css.
  const FMT: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };
  const faces: string[] = [];
  for (const f of design.fonts) {
    const file = f.file.slice(6); const a = opts.assets?.(file);
    if (!a) { warnings.push(`Missing font file for "${f.family}"`); continue; }
    files.set(`assets/fonts/${file}`, a.bytes);
    faces.push(`@font-face{font-family:"${f.family}";src:url("../fonts/${file}") format("${FMT[file.split(".")[1]] ?? "woff2"}");font-weight:${f.weight};font-style:${f.style};font-display:swap}`);
  }
  const cssText = `${faces.join("\n")}${faces.length ? "\n" : ""}${baseCss(design)}\n${[...cssParts].join("\n")}\n`;
  files.set("assets/css/screen.css", opts.minify ? minifyCss(cssText, warnings) : cssText);
  // Ghost's {{pagination}} helper renders partials/pagination.hbs when the theme has one: styled Newer / Older buttons with the page number.
  files.set("partials/pagination.hbs", `<div class="gb-pager">{{#if prev}}<a class="gb-pg gb-pg-prev" href="{{page_url prev}}" rel="prev"><span aria-hidden="true">←</span> ${esc(ctx.t("Newer posts"))}</a>{{else}}<span class="gb-pg gb-pg-prev gb-pg-off" aria-hidden="true">←</span>{{/if}}<span class="gb-pg-info">${esc(ctx.t("Page"))} {{page}} ${esc(ctx.t("of"))} {{pages}}</span>{{#if next}}<a class="gb-pg gb-pg-next" href="{{page_url next}}" rel="next">${esc(ctx.t("Older posts"))} <span aria-hidden="true">→</span></a>{{else}}<span class="gb-pg gb-pg-next gb-pg-off" aria-hidden="true">→</span>{{/if}}</div>`);
  // Ghost's {{recommendations}} helper renders partials/recommendations.hbs when the theme has one (the site's own recommendations, live from Ghost).
  if (usesRecommendations(theme)) files.set("partials/recommendations.hbs", `{{#if recommendations}}<ul class="gb-rec">{{#each recommendations as |rec|}}<li class="gb-rec-i"><a class="gb-rec-a" href="{{rec.url}}" data-recommendation="{{rec.id}}" target="_blank" rel="noopener">{{#if rec.favicon}}<img class="gb-rec-fav" src="{{rec.favicon}}" alt="" width="32" height="32" loading="lazy">{{/if}}<span class="gb-rec-b"><span class="gb-rec-t">{{rec.title}}</span><span class="gb-rec-u">{{readable_url rec.url}}</span>{{#if rec.description}}<span class="gb-rec-d">{{rec.description}}</span>{{/if}}</span></a></li>{{/each}}</ul>{{/if}}`);
  files.set("assets/js/main.js", opts.minify ? minifyJs(MAIN_JS, warnings) : MAIN_JS);
  // robots.txt (FR-SEO-10): a theme-level file Ghost serves instead of its default.
  if (design.seo.robots.trim()) {
    const lines = design.seo.robots.replace(/\r\n?/g, "\n").split("\n").filter((l) => !l.includes("%SITE_URL%") || opts.siteUrl);
    files.set("robots.txt", lines.join("\n").replace(/%SITE_URL%/g, (opts.siteUrl ?? "").replace(/\/+$/, "")).trimEnd() + "\n");
  }
  // Brand colour is a Ghost custom setting so it can be changed later in Ghost Admin without the editor (FR-GH-09).
  // It is applied via a tiny inline override so the static CSS file stays cacheable.
  const brandVar = `{{#if @custom.brand_color}}{{@custom.brand_color}}{{else}}${design.brand}{{/if}}`;
  const def = files.get("default.hbs") as string;
  // Ghost's {{ghost_head}} already adds the favicon <link>; add the Apple touch icon and the browser UI colour from the brand.
  const ic = design.icons;
  const iconTags = `<meta name="theme-color" content="${brandVar}">\n{{#if @site.icon}}<link rel="apple-touch-icon" href="{{@site.icon}}">{{/if}}${ic.svg === "monogram" ? `\n<link rel="icon" type="image/svg+xml" href="{{asset "icon.svg"}}">` : ""}${ic.webManifest ? `\n<link rel="manifest" href="/site.webmanifest/">` : ""}`;
  const missingMeta = !opts.preview && ctx.formEndpoint ? `<meta name="gb-missing" content="${ctx.formEndpoint.replace(/[^\w:/.\-]/g, "")}/e/missing">\n` : "";
  files.set("default.hbs", def.replace("{{ghost_head}}", `${design.consent.enabled && !opts.preview ? CONSENT_DEFAULT + "\n" : ""}<style>${tokensCss(design, brandVar)}</style>\n${iconTags}\n${missingMeta}{{ghost_head}}`));

  // Images travel with the theme (FR-IMG-06 / NFR-02).
  for (const file of usedAssets) {
    const a = opts.assets?.(file);
    if (a) files.set(`assets/images/${file}`, a.bytes); else warnings.push(`Missing image asset ${file}`);
  }

  const custom: Record<string, unknown> = {};
  if (theme.ghostSettings.includes("brand_color")) custom.brand_color = { type: "color", default: design.brand, group: "site", description: "Main brand colour" };
  files.set("package.json", JSON.stringify({
    name: theme.slug, description: `${theme.name} — built with GhostBuilder`, version: theme.version,
    engines: { ghost: ">=5.0.0" }, license: "MIT",
    author: { name: "GhostBuilder", email: opts.authorEmail ?? "theme@example.com" },
    keywords: ["ghost-theme"],
    config: { posts_per_page: 12, card_assets: true, image_sizes: { xxs: { width: 30 }, xs: { width: 100 }, s: { width: 300 }, m: { width: 600 }, l: { width: 1000 }, xl: { width: 2000 } }, custom },
  }, null, 2));
  // llms.txt (FR-SEO-09): a plain-text map of the site, with each page's own words, for AI search engines. Served by a custom route.
  const llms = design.seo.llms;
  if (llms) files.set("llms.hbs", `# {{@site.title}}\n\n{{#if @site.description}}> {{{@site.description}}}\n\n{{/if}}## Pages\n\n{{#get "pages" limit="all" fields="title,url,excerpt"}}{{#foreach pages}}### {{{title}}}\n{{url absolute="true"}}\n\n{{{excerpt words="80"}}}\n\n{{/foreach}}{{/get}}## Posts\n\n{{#get "posts" limit="100" fields="title,url,excerpt"}}{{#foreach posts}}- [{{{title}}}]({{url absolute="true"}}){{#if excerpt}}: {{{excerpt words="30"}}}{{/if}}\n{{/foreach}}{{/get}}`);
  if (design.icons.svg === "monogram") {
    const letter = (design.icons.letter.trim() || theme.name.trim().slice(0, 1) || "G").toUpperCase().replace(/[<>&"']/g, ""); const fill = design.brand, ink = onBrandColor(design.brand);
    files.set("assets/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" rx="14" fill="${fill}"/><text x="32" y="32" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="${letter.length > 1 ? 28 : 36}" font-weight="700" fill="${ink}">${letter}</text></svg>\n`);
  }
  // Web app manifest (FR-GH-08): served by a custom route so it can use the site's own title, description and icon. Values are HTML-escaped by Handlebars, which keeps the JSON valid.
  if (design.icons.webManifest) files.set("manifest.hbs", `{"name":"{{@site.title}}","short_name":"{{@site.title}}","description":"{{@site.description}}","start_url":"/","display":"browser","background_color":"${design.bg}","theme_color":"{{#if @custom.brand_color}}{{@custom.brand_color}}{{else}}${design.brand}{{/if}}"{{#if @site.icon}},"icons":[{"src":"{{@site.icon}}","sizes":"512x512","type":"image/png","purpose":"any"}]{{/if}} }`);
  files.set("routes.yaml", `routes:\n  /:\n    template: home\n${llms ? "  /llms.txt/:\n    template: llms\n    content_type: text/plain\n" : ""}${design.icons.webManifest ? "  /site.webmanifest/:\n    template: manifest\n    content_type: application/manifest+json\n" : ""}\ncollections:\n  /blog/:\n    permalink: /{slug}/\n    template: index\n\ntaxonomies:\n  tag: /tag/{slug}/\n  author: /author/{slug}/\n`);
  return { files, warnings };
}

const MAIN_JS = `(function(){
  var d=document,r=d.documentElement,B=d.body;
  function on(el,ev,fn,o){el&&el.addEventListener(ev,fn,o)}
  var S=function(k,f){return(B&&B.dataset[k])||f};

  // dark / light switch
  d.querySelectorAll("[data-gb-theme-toggle]").forEach(function(t){
  on(t,"click",function(){var cur=r.getAttribute("data-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var n=cur==="dark"?"light":"dark";r.setAttribute("data-theme",n);try{localStorage.setItem("gb-theme",n)}catch(e){}})});

  // phone menu
  var m=d.querySelector("[data-gb-menu]"),nav=d.getElementById("gb-nav");
  if(m&&nav)on(m,"click",function(){var o=nav.classList.toggle("open");m.setAttribute("aria-expanded",o)});
  // dropdowns: Ghost menus are flat, so a link labelled "> Name", "| Name" or "- Name" becomes a child of the link above it (same rule as splitDropdown in util.ts)
  var navUl=nav&&nav.querySelector("ul");
  if(navUl){var last=null,n=0;[].slice.call(navUl.children).forEach(function(li){
    var a=li.querySelector("a"),t=a?a.textContent:"";
    var dm=/^(?:[>|\u00BB]\\s*|[-\u2013]\\s+)(\\S.*)$/.exec(t.trim());
    if(a&&last&&dm){
      a.textContent=dm[1];
      var sub=last.querySelector("ul.gb-sub");
      if(!sub){sub=d.createElement("ul");sub.className="gb-sub";sub.id="gb-sub-"+(n++);last.classList.add("gb-has-sub");
        var b=d.createElement("button");b.type="button";b.className="gb-sub-btn";b.setAttribute("aria-expanded","false");b.setAttribute("aria-controls",sub.id);
        b.innerHTML='<span class="gb-sub-ico" aria-hidden="true"></span><span class="gb-sr"></span>';b.lastChild.textContent=S("sSubmenu","Show submenu");
        on(b,"click",function(e){e.stopPropagation();var p=b.parentNode,o=!p.classList.contains("open");[].forEach.call(navUl.querySelectorAll(".gb-has-sub.open"),function(x){x.classList.remove("open");x.querySelector(".gb-sub-btn").setAttribute("aria-expanded","false")});if(o){p.classList.add("open");b.setAttribute("aria-expanded","true")}});
        last.appendChild(b);last.appendChild(sub)}
      sub.appendChild(li)}
    else last=li});
    on(d,"click",function(){[].forEach.call(navUl.querySelectorAll(".gb-has-sub.open"),function(x){x.classList.remove("open");x.querySelector(".gb-sub-btn").setAttribute("aria-expanded","false")})});
    on(navUl,"mouseleave",function(){navUl.classList.remove("gb-nohover")});
    // arrow keys inside a dropdown: Down from the toggle opens it, Up/Down move between links, Home/End jump
    on(d,"keydown",function(e){var k=e.key;if(k!=="ArrowDown"&&k!=="ArrowUp"&&k!=="Home"&&k!=="End")return;
      var ae=d.activeElement,p=ae&&ae.closest?ae.closest(".gb-has-sub"):null;if(!p||!navUl.contains(p))return;
      var btn=p.querySelector(".gb-sub-btn"),ls=[].slice.call(p.querySelectorAll(".gb-sub a")),i=ls.indexOf(ae);if(!ls.length)return;
      if(ae===btn){if(k==="ArrowDown"){e.preventDefault();p.classList.add("open");btn.setAttribute("aria-expanded","true");ls[0].focus()}return}
      if(i<0)return;e.preventDefault();
      if(k==="ArrowDown")ls[(i+1)%ls.length].focus();else if(k==="ArrowUp"){if(i===0)btn.focus();else ls[i-1].focus()}else if(k==="Home")ls[0].focus();else ls[ls.length-1].focus()});
    on(d,"keydown",function(e){if(e.key==="Escape"){navUl.classList.add("gb-nohover");[].forEach.call(navUl.querySelectorAll(".gb-has-sub.open"),function(x){x.classList.remove("open");var b=x.querySelector(".gb-sub-btn");b.setAttribute("aria-expanded","false");b.focus()})}})}

  // live bits: past events, countdowns, directory filter, today's opening hours
  [].forEach.call(d.querySelectorAll("[data-gb-hidepast]"),function(ol){
    var t=new Date(),today=t.getFullYear()+"-"+("0"+(t.getMonth()+1)).slice(-2)+"-"+("0"+t.getDate()).slice(-2),shown=0,max=parseInt(ol.getAttribute("data-gb-max"),10)||0;
    [].forEach.call(ol.children,function(li){if(!li.hasAttribute("data-gb-date"))return;if(li.getAttribute("data-gb-date")<today)li.hidden=true;else if(max&&shown>=max)li.hidden=true;else{if(!shown)li.setAttribute("data-gb-next","");shown++;var r=li.querySelector("[data-gb-rel]");if(r){var n=Math.round((new Date(li.getAttribute("data-gb-date")+"T00:00:00")-new Date(today+"T00:00:00"))/864e5);r.textContent=n<=0?ol.getAttribute("data-t-today"):n===1?ol.getAttribute("data-t-tomorrow"):(ol.getAttribute("data-t-in")||"").replace("{n}",n)}}});
    [].forEach.call(ol.querySelectorAll("[data-gb-mh]"),function(h){var n=h.nextElementSibling,any=false;while(n&&!n.hasAttribute("data-gb-mh")){if(!n.hidden)any=true;n=n.nextElementSibling}h.hidden=!any});
    var e=ol.parentNode.querySelector(".gb-ev-empty");if(e&&!shown)e.hidden=false});
  [].forEach.call(d.querySelectorAll("[data-gb-countdown]"),function(el){
    var end=new Date(el.getAttribute("data-gb-countdown")).getTime(),cells={},iv;if(isNaN(end))return;
    [].forEach.call(el.querySelectorAll("[data-gb-cd]"),function(c){cells[c.getAttribute("data-gb-cd")]=c});
    function tick(){var ms=end-Date.now();
      if(ms<=0){el.textContent="";var p=d.createElement("p");p.className="gb-cd-done";p.textContent=el.getAttribute("data-done")||"";el.appendChild(p);clearInterval(iv);return}
      var s=Math.floor(ms/1000),v={Days:Math.floor(s/86400),Hours:Math.floor(s%86400/3600),Minutes:Math.floor(s%3600/60),Seconds:s%60};
      for(var k in v)if(cells[k])cells[k].textContent=k==="Days"?v[k]:("0"+v[k]).slice(-2)}
    iv=setInterval(tick,1000);tick()});
  [].forEach.call(d.querySelectorAll("[data-gb-dir]"),function(box){
    var q=box.querySelector("input"),items=[].slice.call(box.querySelectorAll("[data-gb-text]")),none=box.querySelector(".gb-dir-none");
    if(q)on(q,"input",function(){var v=q.value.trim().toLowerCase(),n=0;items.forEach(function(li){var m=!v||li.getAttribute("data-gb-text").indexOf(v)>-1;li.hidden=!m;if(m)n++});if(none)none.hidden=n>0})});
  [].forEach.call(d.querySelectorAll("[data-gb-hours]"),function(el){var dow=String(new Date().getDay());[].forEach.call(el.querySelectorAll("[data-gb-dow]"),function(r){if(r.getAttribute("data-gb-dow")===dow){r.classList.add("gb-today");r.setAttribute("aria-current","date")}})});

  // background video: stays still for visitors who prefer reduced motion (the poster shows), and only plays while on screen
  [].forEach.call(d.querySelectorAll(".gb-bgm-vid"),function(v){
    if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches){v.removeAttribute("autoplay");v.pause();v.hidden=true;return}
    if(window.IntersectionObserver)new window.IntersectionObserver(function(en){var p=v.play&&en[0].isIntersecting?v.play():null;if(p&&p.catch)p.catch(function(){});if(!en[0].isIntersecting)v.pause()}).observe(v)});
  // announcement bar: closable, and the browser remembers it was closed
  [].forEach.call(d.querySelectorAll("[data-gb-cal]"),function(r){var n=+r.getAttribute("data-gb-n")||1,st=r.getAttribute("data-gb-start").split("-"),now=new Date(),ty=now.getFullYear(),tm=now.getMonth()+1,p2=function(x){return(x<10?"0":"")+x},c=r.querySelector('[data-gb-d="'+ty+"-"+p2(tm)+"-"+p2(now.getDate())+'"]');
    if(c){c.className+=" gb-cal-today";c.setAttribute("aria-current","date")}
    var tr=r.querySelector(".gb-calc-track");if(!tr)return;var sl=[].slice.call(tr.children);
    if(r.hasAttribute("data-gb-follow")){var i0=(ty-(+st[0]))*12+tm-(+st[1]);i0=Math.max(0,Math.min(i0,sl.length-n));sl.forEach(function(s,i){s.hidden=!(i>=i0&&i<i0+n)})}
    var vis=sl.filter(function(s){return!s.hidden}),bar=r.querySelector(".gb-calc-bar"),dots=r.querySelector(".gb-calc-dots"),lab=bar.querySelector(".gb-calc-label"),pv=bar.querySelector("[data-gb-cprev]"),nx=bar.querySelector("[data-gb-cnext]"),ix=0,rm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(vis.length<2)return;bar.hidden=false;dots.hidden=false;
    var db=vis.map(function(s,i){var b=d.createElement("button");b.type="button";b.className="gb-calc-dot";b.setAttribute("aria-label",s.getAttribute("aria-label"));on(b,"click",function(){go(i)});dots.appendChild(b);return b});
    function ui(){lab.textContent=vis[ix].getAttribute("aria-label");pv.disabled=ix===0;nx.disabled=ix===vis.length-1;db.forEach(function(b,i){b.setAttribute("aria-current",i===ix?"true":"false")})}
    function go(i){ix=Math.max(0,Math.min(vis.length-1,i));var w=tr.clientWidth*ix*(getComputedStyle(tr).direction==="rtl"?-1:1);tr.scrollTo({left:w,behavior:rm?"auto":"smooth"});ui()}
    on(pv,"click",function(){go(ix-1)});on(nx,"click",function(){go(ix+1)});
    on(tr,"scroll",function(){var k=Math.round(Math.abs(tr.scrollLeft)/(tr.clientWidth||1));if(k!==ix&&k>=0&&k<vis.length){ix=k;ui()}});ui()});
  [].forEach.call(d.querySelectorAll("[data-gb-announce]"),function(el){var k="gb-ann-"+el.getAttribute("data-gb-announce"),st=null;try{st=localStorage.getItem(k)}catch(e){}
    if(st){el.hidden=true;return}var b=el.querySelector("[data-gb-ann-close]");if(b){b.hidden=false;on(b,"click",function(){el.hidden=true;try{localStorage.setItem(k,"1")}catch(e){}})}});
  // hero carousel: a scroll-snap track that works (swipe, scroll, keyboard) without JS; JS adds buttons, dots and optional autoplay
  [].forEach.call(d.querySelectorAll("[data-gb-carousel]"),function(box){
    var tr=box.querySelector(".gb-hc-track"),sl=tr?[].slice.call(tr.children):[],ctrl=box.querySelector(".gb-hc-ctrl");if(!tr||sl.length<2||!ctrl)return;
    var sec=Number(box.getAttribute("data-gb-autoplay"))||0,dots=ctrl.querySelector(".gb-hc-dots"),pb=ctrl.querySelector("[data-gb-hc-pause]"),cur=0,timer=0,paused=false,seen=true,hover=false,rm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ctrl.hidden=false;
    function rtl(){return window.getComputedStyle(tr).direction==="rtl"?-1:1}
    function go(i,smooth){cur=(i+sl.length)%sl.length;tr.scrollTo({left:rtl()*cur*tr.clientWidth,behavior:smooth&&!rm?"smooth":"auto"})}
    function mark(){[].forEach.call(sl,function(x,k){x.setAttribute("aria-label",(k+1)+" / "+sl.length)});if(dots)[].forEach.call(dots.children,function(b,k){if(k===cur)b.setAttribute("aria-current","true");else b.removeAttribute("aria-current")})}
    if(dots)sl.forEach(function(x,k){var b=d.createElement("button");b.type="button";b.className="gb-hc-dot";b.setAttribute("aria-label",box.getAttribute("data-l-dot")+" "+(k+1));on(b,"click",function(){go(k,true);stop()});dots.appendChild(b)});
    var raf=0;on(tr,"scroll",function(){if(raf)return;raf=window.requestAnimationFrame(function(){raf=0;var n=Math.round(Math.abs(tr.scrollLeft)/Math.max(tr.clientWidth,1));if(n!==cur&&n<sl.length){cur=n;mark()}})});
    var pv=ctrl.querySelector("[data-gb-hc-prev]"),nx=ctrl.querySelector("[data-gb-hc-next]");
    if(pv)on(pv,"click",function(){go(cur-1,true);stop()});if(nx)on(nx,"click",function(){go(cur+1,true);stop()});
    function tick(){if(!paused&&!hover&&seen&&!d.hidden&&!box.contains(d.activeElement))go(cur+1,true)}
    function start(){if(sec&&!rm&&!timer)timer=window.setInterval(tick,sec*1000)}
    function stop(){paused=true;if(timer){window.clearInterval(timer);timer=0}if(pb){pb.setAttribute("data-paused","");pb.setAttribute("aria-label",box.getAttribute("data-l-play"))}}
    if(pb){if(!sec||rm)pb.hidden=true;on(pb,"click",function(){if(paused){paused=false;pb.removeAttribute("data-paused");pb.setAttribute("aria-label",box.getAttribute("data-l-pause"));start()}else stop()})}
    on(box,"mouseenter",function(){hover=true});on(box,"mouseleave",function(){hover=false});
    if(window.IntersectionObserver)new window.IntersectionObserver(function(en){seen=en[0].isIntersecting}).observe(box);
    mark();start()});
  // tabs: panels are all visible without JS; with JS they become real tabs (roving focus, arrows, Home/End)
  [].forEach.call(d.querySelectorAll("[data-gb-tabs]"),function(box){
    var tl=box.querySelector("[role=tablist]"),tabs=[].slice.call(box.querySelectorAll("[role=tab]")),panels=[].slice.call(box.querySelectorAll("[role=tabpanel]"));if(!tl||tabs.length<2)return;
    tl.hidden=false;
    function show(i,focus){tabs.forEach(function(t,k){var on=k===i;t.setAttribute("aria-selected",on);t.tabIndex=on?0:-1;panels[k].hidden=!on});if(focus)tabs[i].focus()}
    tabs.forEach(function(t,i){on(t,"click",function(){show(i)});on(t,"keydown",function(e){var k=e.key,n=-1;
      if(k==="ArrowRight"||k==="ArrowDown")n=(i+1)%tabs.length;else if(k==="ArrowLeft"||k==="ArrowUp")n=(i-1+tabs.length)%tabs.length;else if(k==="Home")n=0;else if(k==="End")n=tabs.length-1;
      if(n>-1){e.preventDefault();show(n,true)}})});
    show(0)});
  // expandable features: optionally only one open at a time
  [].forEach.call(d.querySelectorAll("[data-gb-single]"),function(box){[].forEach.call(box.querySelectorAll("details"),function(x){on(x,"toggle",function(){if(x.open)[].forEach.call(box.querySelectorAll("details"),function(y){if(y!==x)y.open=false})})})});

  // pictures and files on the page that come back 404 (Ghost serves those without the theme's 404 page): tell the editor once each
  (function(){var m=d.querySelector('meta[name="gb-missing"]');if(!m||!navigator.sendBeacon)return;var url=m.getAttribute("content"),seen={},n=0;
    function send(p){if(seen[p]||n>=5)return;seen[p]=1;n++;navigator.sendBeacon(url,new Blob([JSON.stringify({path:p,kind:"asset",page:location.pathname,ref:location.href})],{type:"text/plain"}))}
    function same(u){try{var a=new URL(u,location.href);return a.origin===location.origin&&a.pathname!=="/"?a:null}catch(x){return null}}
    function scan(){[].forEach.call(performance.getEntriesByType("resource"),function(e){if(e.responseStatus===404){var a=same(e.name);if(a&&a.pathname.indexOf("/ghost/")!==0)send(a.pathname)}})}
    if(d.readyState==="complete")setTimeout(scan,300);else window.addEventListener("load",function(){setTimeout(scan,300)});
    // browsers that do not report the status (Safari), and failures this script did not see: a failed element is checked with a HEAD request first
    function head(u){var a=same(u);if(!a||seen[a.pathname]||a.pathname.indexOf("/ghost/")===0||!window.fetch)return;fetch(a.pathname+a.search,{method:"HEAD",cache:"no-store"}).then(function(r){if(r.status===404)send(a.pathname)}).catch(function(){})}
    d.addEventListener("error",function(e){var t=e.target;if(t&&t.tagName&&/^(IMG|SOURCE|VIDEO|AUDIO|SCRIPT|LINK)$/.test(t.tagName))head(t.currentSrc||t.src||t.href)},true);
    function pics(){[].forEach.call(d.images,function(i){if(i.complete&&!i.naturalWidth&&i.currentSrc)head(i.currentSrc)})}
    if(d.readyState==="complete")setTimeout(pics,300);else window.addEventListener("load",function(){setTimeout(pics,300)})})();
  // third-party embeds wait for consent: no src until cookies are accepted (or the visitor presses Load content)
  function loadGate(g){var f=g.querySelector("iframe[data-src]");if(f){f.src=f.getAttribute("data-src");f.removeAttribute("data-src")}g.className+=" gb-gate-on"}
  window.gbLoadGates=function(){[].forEach.call(d.querySelectorAll("[data-gb-gate]"),loadGate)};
  [].forEach.call(d.querySelectorAll("[data-gb-gate]"),function(g){on(g.querySelector("[data-gb-gate-load]"),"click",function(){loadGate(g)})});
  // cookie consent (Google Consent Mode v2). Scripts written as <script type="text/plain" data-gb-consent="analytics"> only run once consent is granted.
  var cb=d.querySelector(".gb-consent[data-gb-consent]"),co=d.querySelector("[data-gb-consent-open]");
  if(cb&&co){
    var CK="gb-consent",cs=null;try{cs=localStorage.getItem(CK)}catch(e){}
    function applyConsent(v){var g=v==="granted"?"granted":"denied";if(window.gtag)window.gtag("consent","update",{ad_storage:g,analytics_storage:g,ad_user_data:g,ad_personalization:g});
      if(v==="granted"&&window.gbLoadGates)window.gbLoadGates();if(v==="granted")[].forEach.call(d.querySelectorAll('script[type="text/plain"][data-gb-consent="analytics"]'),function(o){var s=d.createElement("script");[].forEach.call(o.attributes,function(a){if(a.name!=="type"&&a.name!=="data-gb-consent")s.setAttribute(a.name,a.value)});s.text=o.text;o.parentNode.replaceChild(s,o)})}
    function choose(v){try{localStorage.setItem(CK,v)}catch(e){}applyConsent(v);cb.hidden=true;co.hidden=false}
    if(cs==="granted"||cs==="denied"){applyConsent(cs);co.hidden=false}else cb.hidden=false;
    on(cb.querySelector("[data-gb-consent-accept]"),"click",function(){choose("granted")});
    on(cb.querySelector("[data-gb-consent-reject]"),"click",function(){choose("denied")});
    on(co,"click",function(){co.hidden=true;cb.hidden=false;var b=cb.querySelector("[data-gb-consent-accept]");if(b)b.focus()})}

  // search: Ctrl/Cmd+K or "/" opens Ghost's own search window
  on(d,"keydown",function(e){
    var el=e.target,typing=el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)),k=(e.key||"").toLowerCase();
    var hot=((e.ctrlKey||e.metaKey)&&k==="k")||(k==="/"&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey);
    if(!hot)return;var s=d.querySelector("[data-ghost-search]");if(s){e.preventDefault();s.click()}});

  // reading progress
  var p=d.querySelector("[data-gb-progress]");
  if(p)on(window,"scroll",function(){var h=r.scrollHeight-innerHeight;p.style.width=(h>0?Math.min(100,scrollY/h*100):0)+"%"},{passive:true});

  // post content media: a tall (portrait) embed or uploaded video gets a tall frame instead of a 16:9 one
  [].forEach.call(d.querySelectorAll(".kg-embed-card iframe,.kg-video-card video"),function(m){var w=parseInt(m.getAttribute("width"),10),h=parseInt(m.getAttribute("height"),10);if(w&&h&&h>w*1.1){if(m.tagName==="VIDEO"){var c=m.closest(".kg-video-card");if(c)c.classList.add("gb-vid-portrait")}else m.classList.add("gb-embed-portrait")}});

  // code blocks: language bar, copy button, syntax colours, optional line numbers
  var KW={
    js:"break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return super switch this throw try typeof var void while with yield async await static get set null true false undefined from as",
    py:"and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return try while with yield True False self",
    go:"break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false",
    rust:"as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while",
    java:"abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public return short static super switch this throw throws try void volatile while null true false",
    c:"auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while NULL true false class namespace template using",
    sh:"if then else elif fi for while do done case esac function in return exit export local echo cd",
    sql:"select from where insert into values update set delete create table drop alter join left right inner outer on group by order having limit and or not null as distinct union",
    json:"true false null"};
  KW.ts=KW.js+" interface type enum implements private public protected readonly namespace declare abstract keyof";
  var ALIAS={javascript:"js",jsx:"js",mjs:"js",typescript:"ts",tsx:"ts",python:"py",golang:"go",rs:"rust",bash:"sh",shell:"sh",zsh:"sh",yml:"yaml",cpp:"c","c++":"c",cs:"c",csharp:"c",kotlin:"java",php:"js"};
  var NAME={js:"JavaScript",ts:"TypeScript",py:"Python",go:"Go",rust:"Rust",java:"Java",c:"C / C++",sh:"Shell",sql:"SQL",json:"JSON",css:"CSS",html:"HTML",xml:"XML",yaml:"YAML"};
  var LINE={js:"//",ts:"//",go:"//",rust:"//",java:"//",c:"//",py:"#",sh:"#",yaml:"#",sql:"--"};
  function esc(x){return x.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
  function span(c,x){return x.split("\\n").map(function(l){return c&&l?'<span class="gb-tk-'+c+'">'+esc(l)+"</span>":esc(l)}).join("\\n")}
  function highlight(code,lang){
    var set={};(KW[lang]||"").split(" ").forEach(function(w){if(w)set[w]=1});
    var lc=LINE[lang],cm=(lang==="html"||lang==="xml")?"<!--[\\\\s\\\\S]*?-->":"/\\\\*[\\\\s\\\\S]*?\\\\*/"+(lc?"|"+lc.replace(/[-\\/\\\\^$*+?.()|[\\]{}]/g,"\\\\$&")+"[^\\\\n]*":"");
    var tag=(lang==="html"||lang==="xml")?"|<\\\\/?[A-Za-z][\\\\w:-]*|\\\\/?>":"";
    var re=new RegExp("("+cm+")|(\\"(?:\\\\\\\\.|[^\\"\\\\\\\\\\\\n])*\\"|'(?:\\\\\\\\.|[^'\\\\\\\\\\\\n])*'|\`(?:\\\\\\\\.|[^\`\\\\\\\\])*\`)|(0x[0-9a-fA-F]+|\\\\b\\\\d[\\\\d_]*(?:\\\\.\\\\d+)?\\\\b)|(\\\\b[A-Za-z_$][\\\\w$]*\\\\b)"+tag,"g");
    var out="",i=0,mm;
    while((mm=re.exec(code))){
      out+=span("",code.slice(i,mm.index));i=re.lastIndex;
      if(mm[1])out+=span("c",mm[0]);else if(mm[2])out+=span("s",mm[0]);else if(mm[3])out+=span("n",mm[0]);
      else if(mm[4]){var w=mm[4];out+=set[w]?span("k",w):(code.charAt(i)==="("?span("f",w):span("",w))}
      else out+=span("k",mm[0]);
      if(mm[0]==="")re.lastIndex++}
    return out+span("",code.slice(i))}
  d.querySelectorAll(".gb-prose pre").forEach(function(pre){
    if(pre.parentNode.classList.contains("gb-code"))return;
    var code=pre.querySelector("code")||pre,cls=(code.className||"").match(/language-([\\w+#-]+)/),raw=cls?cls[1].toLowerCase():"",lang=ALIAS[raw]||raw;
    var text=code.textContent.replace(/\\n$/,"");
    if(/^(js|ts|py|go|rust|java|c|sh|sql|json|css|html|xml|yaml)$/.test(lang)){
      var html=highlight(text,lang==="css"?"c":lang);
      if(lang==="css"||lang==="yaml"||lang==="html"||lang==="xml"||lang==="json"){html=highlight(text,lang)}
      if(pre.closest(".gb-code-ln"))html=html.split("\\n").map(function(l){return'<span class="gb-ln">'+l+"</span>"}).join("");
      code.innerHTML=html}
    else if(pre.closest(".gb-code-ln")){code.innerHTML=text.split("\\n").map(function(l){return'<span class="gb-ln">'+esc(l)+"</span>"}).join("")}
    var box=d.createElement("div");box.className="gb-code";var bar=d.createElement("div");bar.className="gb-code-bar";
    var lab=d.createElement("span");lab.className="gb-code-lang";lab.textContent=NAME[lang]||raw||"Code";
    var b=d.createElement("button");b.type="button";b.className="gb-copy";b.textContent=S("sCopy","Copy");
    on(b,"click",function(){
      function done(){b.textContent=S("sCopied","Copied");setTimeout(function(){b.textContent=S("sCopy","Copy")},1500)}
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,function(){});
      else{var ta=d.createElement("textarea");ta.value=text;ta.style.position="fixed";ta.style.opacity="0";d.body.appendChild(ta);ta.select();try{d.execCommand("copy");done()}catch(e){}ta.remove()}});
    bar.appendChild(lab);bar.appendChild(b);pre.parentNode.insertBefore(box,pre);box.appendChild(bar);box.appendChild(pre)});

  // table of contents
  var toc=d.querySelector("[data-gb-toc]");
  if(toc){var hs=toc.querySelectorAll("h2,h3");if(hs.length){var ul=d.createElement("ul");ul.className="gb-toc";hs.forEach(function(h){if(!h.id)h.id=h.textContent.toLowerCase().replace(/[^a-z0-9]+/g,"-");var li=d.createElement("li"),a=d.createElement("a");a.href="#"+h.id;a.textContent=h.textContent;li.appendChild(a);ul.appendChild(li)});toc.parentNode.insertBefore(ul,toc)}}

  // sticky bar: appears after the reader has scrolled a little; closing it is remembered
  [].forEach.call(d.querySelectorAll("[data-gb-sticky]"),function(bar){var k="gb-sc-"+bar.getAttribute("data-gb-sticky"),st=null;try{st=localStorage.getItem(k)}catch(e){}if(st)return;var after=+bar.getAttribute("data-after")||0,x=bar.querySelector("[data-gb-sticky-close]"),gone=false;
    function chk(){if(gone)return;bar.hidden=(window.pageYOffset||r.scrollTop)<after}on(window,"scroll",chk,{passive:true});chk();if(x)on(x,"click",function(){gone=true;bar.hidden=true;try{localStorage.setItem(k,"1")}catch(e){}})});
  // code in tabs: copy the code of the visible tab
  [].forEach.call(d.querySelectorAll("[data-gb-copycode]"),function(b){on(b,"click",function(){var pre=b.closest(".gb-ct-panel")&&b.closest(".gb-ct-panel").querySelector("pre"),text=pre?pre.textContent:"",old=b.textContent;function done(){b.textContent=b.getAttribute("data-done")||old;setTimeout(function(){b.textContent=old},1500)}
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,function(){});else{var ta=d.createElement("textarea");ta.value=text;ta.style.position="fixed";ta.style.opacity="0";d.body.appendChild(ta);ta.select();try{d.execCommand("copy");done()}catch(e){}ta.remove()}})});
  // full-height heroes fill the screen below the header: publish the header height as --gb-hh
  (function(){var hd=d.querySelector(".gb-header");if(!hd)return;function m(){r.style.setProperty("--gb-hh",hd.offsetHeight+"px")}m();on(window,"resize",m);if(window.ResizeObserver)new ResizeObserver(m).observe(hd)})();
  // cursor spotlight: the light follows the pointer; still when motion is reduced
  [].forEach.call(d.querySelectorAll("[data-gb-spot]"),function(el){if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;on(el,"pointermove",function(e){var b=el.getBoundingClientRect();el.style.setProperty("--mx",(e.clientX-b.left)+"px");el.style.setProperty("--my",(e.clientY-b.top)+"px")})});
  // numbers that count up when they scroll into view
  var cu=d.querySelectorAll("[data-gb-countup]");
  if(cu.length&&"IntersectionObserver" in window&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var io3=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io3.unobserve(e.target);var el=e.target,to=parseFloat(el.getAttribute("data-gb-countup")),dec=parseInt(el.getAttribute("data-dec")||"0",10),t0=null;function step(t){if(t0===null)t0=t;var k=Math.min(1,(t-t0)/1200),v=to*(1-Math.pow(1-k,3));el.textContent=v.toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});if(k<1)requestAnimationFrame(step)}el.textContent=(0).toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});requestAnimationFrame(step)})},{threshold:.4});cu.forEach(function(el){io3.observe(el)})}
  // typewriter headline: types each word, holds it, deletes it
  d.querySelectorAll("[data-gb-type]").forEach(function(el){
    if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    var ws=(el.getAttribute("data-gb-type")||"").split("|").filter(Boolean);if(ws.length<2)return;
    var sp={slow:1.6,normal:1,fast:.6}[el.getAttribute("data-speed")]||1,i=0,n=ws[0].length,del=true;
    function tick(){if(!el.isConnected)return;var w=ws[i];
      if(!del){n++;el.textContent=w.slice(0,n);if(n>=w.length){del=true;setTimeout(tick,1700*sp)}else setTimeout(tick,75*sp)}
      else{n--;el.textContent=w.slice(0,n);if(n<=0){del=false;i=(i+1)%ws.length;setTimeout(tick,300*sp)}else setTimeout(tick,40*sp)}}
    setTimeout(tick,1700*sp)});
  // flip cards: tap to flip on touch screens (hover and focus work on their own)
  d.querySelectorAll(".gb-flp-item").forEach(function(li){
    on(li,"click",function(e){if(e.target.closest&&e.target.closest("a"))return;li.classList.toggle("is-flipped")});
    on(li,"keydown",function(e){if((e.key==="Enter"||e.key===" ")&&e.target===li){e.preventDefault();li.classList.toggle("is-flipped")}})});
  // sequences (chat bubbles): appear one after another when scrolled into view
  d.querySelectorAll("[data-gb-seq]").forEach(function(ol){
    if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    [].slice.call(ol.children).forEach(function(c,i){c.style.setProperty("--i",i)});ol.classList.add("gb-seq-wait");
    var io=new IntersectionObserver(function(es){if(!es[0].isIntersecting)return;io.disconnect();ol.classList.remove("gb-seq-wait");ol.classList.add("gb-seq-go")},{threshold:.25});io.observe(ol)});
  // progress rings: fill from zero when scrolled into view
  d.querySelectorAll("[data-gb-ring]").forEach(function(r){
    if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    var to=r.getAttribute("data-gb-ring");r.style.setProperty("--p","0");
    var io=new IntersectionObserver(function(es){if(!es[0].isIntersecting)return;io.disconnect();requestAnimationFrame(function(){r.style.setProperty("--p",to)})},{threshold:.4});io.observe(r)});
  // words that light up as the section scrolls past
  d.querySelectorAll("[data-gb-reveal]").forEach(function(box){
    if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    var ws=[].slice.call(box.querySelectorAll(".gb-srv-w"));if(!ws.length)return;box.classList.add("gb-srv-js");var tick=false;
    function upd(){tick=false;var r=box.getBoundingClientRect(),vh=innerHeight,p=Math.max(0,Math.min(1,(vh*.85-r.top)/(r.height+vh*.25))),n=Math.round(p*ws.length);if(innerHeight+scrollY>=d.documentElement.scrollHeight-2)n=ws.length;ws.forEach(function(w,i){w.classList.toggle("on",i<n)})}
    function sched(){if(!tick){tick=true;requestAnimationFrame(upd)}}
    on(window,"scroll",sched,{passive:true});on(window,"resize",sched);upd()});
  // terminal: type the commands, print the output
  d.querySelectorAll("[data-gb-term]").forEach(function(box){
    if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    var ls=[].slice.call(box.querySelectorAll(".gb-trm-l")),body=box.querySelector(".gb-trm-body");if(!ls.length||!body)return;
    var sp={slow:1.7,normal:1,fast:.55}[box.getAttribute("data-speed")]||1;body.style.minHeight=body.offsetHeight+"px";ls.forEach(function(l){l.hidden=true});
    function run(i){if(i>=ls.length)return;var l=ls[i];l.hidden=false;var t=l.classList.contains("gb-trm-cmd")&&l.querySelector(".gb-trm-t");
      if(t){var full=t.textContent,n=0;t.textContent="";(function ty(){n++;t.textContent=full.slice(0,n);if(n<full.length)setTimeout(ty,45*sp);else setTimeout(function(){run(i+1)},350*sp)})()}else setTimeout(function(){run(i+1)},280*sp)}
    var io=new IntersectionObserver(function(es){if(!es[0].isIntersecting)return;io.disconnect();run(0)},{threshold:.3});io.observe(box)});
  // photo deck: send the top photo to the back, or bring the last one forward
  d.querySelectorAll("[data-gb-deck]").forEach(function(box){
    var ol=box.querySelector(".gb-pdk-stack"),cnt=box.querySelector(".gb-pdk-count");if(!ol||ol.children.length<2)return;
    var rm=matchMedia("(prefers-reduced-motion: reduce)").matches,busy=false;
    function paint(){var cs=[].slice.call(ol.children);cs.forEach(function(c,i){c.style.setProperty("--i",Math.min(i,3));c.style.setProperty("--z",i);c.classList.toggle("is-top",i===0);c.classList.toggle("is-far",i>3);c.setAttribute("aria-hidden",i?"true":"false")});
      if(cnt)cnt.textContent=ol.firstElementChild.getAttribute("data-n")+" / "+cs.length}
    box.classList.add("gb-pdk-js");paint();
    function next(){if(busy)return;var top=ol.firstElementChild;
      if(rm){ol.appendChild(top);paint();return}
      busy=true;top.classList.add("is-out");setTimeout(function(){top.classList.remove("is-out");ol.appendChild(top);paint();busy=false},380)}
    function prev(){if(busy)return;ol.insertBefore(ol.lastElementChild,ol.firstElementChild);paint()}
    on(box.querySelector("[data-gb-deck-next]"),"click",next);on(box.querySelector("[data-gb-deck-prev]"),"click",prev);on(ol,"click",next);
    on(box,"keydown",function(e){if(e.key==="ArrowRight"){e.preventDefault();next()}else if(e.key==="ArrowLeft"){e.preventDefault();prev()}})});
  // story circles: a full-screen viewer with progress bars (tap right or left to move, Esc to close)
  d.querySelectorAll("[data-gb-stories]").forEach(function(box){
    if(!d.createElement("dialog").showModal)return;
    var rings=[].slice.call(box.querySelectorAll("[data-gb-story]")),rm=matchMedia("(prefers-reduced-motion: reduce)").matches,secs=(parseInt(box.getAttribute("data-sec"),10)||6),dlg,si=0,pi=0,timer,paused=false,from;
    function slidesOf(i){return[].slice.call(rings[i].parentNode.querySelectorAll(".gb-stc-slides li"))}
    function T(k){return box.getAttribute("data-t-"+k)||""}
    function stop(){clearTimeout(timer)}
    function show(s,p){si=s;pi=p;var sl=slidesOf(s),cur=sl[p],img=dlg.querySelector(".gb-stc-img"),st=dlg.querySelector(".gb-stc-stage"),bars=dlg.querySelector(".gb-stc-bars");stop();
      bars.innerHTML=sl.map(function(_,k){return'<i class="'+(k<p?"is-done":k===p?"is-cur":"")+'"><b></b></i>'}).join("");
      dlg.querySelector(".gb-stc-who").textContent=rings[s].querySelector(".gb-stc-lab").textContent;dlg.querySelector(".gb-stc-cap").textContent=cur.textContent;dlg.style.setProperty("--gb-stc-s",secs+"s");
      st.style.setProperty("--gb-ph",cur.getAttribute("data-ph")||"230");var src=cur.getAttribute("data-src");
      if(src){img.hidden=false;img.src=src;img.alt=cur.getAttribute("data-alt")||""}else{img.hidden=true;img.removeAttribute("src")}
      rings[s].classList.add("is-seen");if(!rm&&!paused)timer=setTimeout(fwd,secs*1000)}
    function fwd(){var n=slidesOf(si).length;if(pi+1<n)show(si,pi+1);else if(si+1<rings.length)show(si+1,0);else dlg.close()}
    function back(){if(pi>0)show(si,pi-1);else if(si>0)show(si-1,slidesOf(si-1).length-1);else show(si,0)}
    function open(i){dlg=d.createElement("dialog");dlg.className="gb-stc-dlg";dlg.setAttribute("aria-label",rings[i].querySelector(".gb-stc-lab").textContent);paused=false;
      dlg.innerHTML='<div class="gb-stc-bars"></div><div class="gb-stc-top"><span class="gb-stc-who"></span><span class="gb-stc-ctl">'+(rm?"":'<button type="button" class="gb-stc-pause" aria-pressed="false" aria-label="'+T("pause")+'">&#10074;&#10074;</button>')+'<button type="button" class="gb-stc-x" aria-label="'+T("close")+'">&times;</button></span></div><div class="gb-stc-stage"><img class="gb-stc-img" alt=""></div><p class="gb-stc-cap" aria-live="polite"></p><button type="button" class="gb-stc-prev" aria-label="'+T("prev")+'"></button><button type="button" class="gb-stc-next" aria-label="'+T("next")+'"></button>';
      d.body.appendChild(dlg);on(dlg.querySelector(".gb-stc-x"),"click",function(){dlg.close()});on(dlg.querySelector(".gb-stc-next"),"click",fwd);on(dlg.querySelector(".gb-stc-prev"),"click",back);
      var pb=dlg.querySelector(".gb-stc-pause");on(pb,"click",function(){paused=!paused;dlg.classList.toggle("gb-stc-paused",paused);pb.setAttribute("aria-pressed",paused?"true":"false");pb.setAttribute("aria-label",paused?T("play"):T("pause"));if(paused)stop();else timer=setTimeout(fwd,secs*1000)});
      on(dlg,"keydown",function(e){if(e.key==="ArrowRight"){e.preventDefault();fwd()}else if(e.key==="ArrowLeft"){e.preventDefault();back()}});
      on(dlg,"close",function(){stop();dlg.remove();if(from)from.focus()});on(dlg,"click",function(e){if(e.target===dlg)dlg.close()});
      dlg.showModal();show(i,0)}
    rings.forEach(function(a,i){on(a,"click",function(e){e.preventDefault();from=a;open(i)})})});
  // vinyl player: the record turns while the audio plays
  d.querySelectorAll("[data-gb-vinyl]").forEach(function(box){var a=box.querySelector("audio");if(!a)return;function set(v){box.classList.toggle("is-playing",v)}on(a,"play",function(){set(true)});on(a,"pause",function(){set(false)});on(a,"ended",function(){set(false)})});
  // image scrubber: drag across the picture, or use the slider, to turn through the frames
  d.querySelectorAll("[data-gb-scrub]").forEach(function(box){
    var fr=[].slice.call(box.querySelectorAll(".gb-isc-fr")),rg=box.querySelector(".gb-isc-range"),cap=box.querySelector(".gb-isc-cap"),st=box.querySelector(".gb-isc-stage"),n=fr.length,cur=0,loop=box.hasAttribute("data-loop"),rm=matchMedia("(prefers-reduced-motion: reduce)").matches;if(n<2||!rg||!st)return;
    box.classList.add("gb-isc-js");
    function go(i){i=loop?((i%n)+n)%n:Math.max(0,Math.min(n-1,i));if(i===cur)return;fr[cur].classList.remove("is-on");fr[i].classList.add("is-on");cur=i;rg.value=i;if(cap)cap.textContent=fr[i].getAttribute("data-cap")||""}
    on(rg,"input",function(){go(+rg.value)});
    var down=false,x0=0,i0=0;
    on(st,"pointerdown",function(e){down=true;x0=e.clientX;i0=cur;if(st.setPointerCapture)st.setPointerCapture(e.pointerId)});
    on(st,"pointermove",function(e){if(!down)return;var step=Math.max(24,st.clientWidth/Math.max(n,6));go(i0+Math.round((e.clientX-x0)/step)*(getComputedStyle(st).direction==="rtl"?-1:1))});
    on(st,"pointerup",function(){down=false});on(st,"pointercancel",function(){down=false});
    if(box.hasAttribute("data-spin")&&!rm&&"IntersectionObserver" in window){var io=new IntersectionObserver(function(es){if(!es[0].isIntersecting)return;io.disconnect();var k=0,iv=setInterval(function(){k++;if(k>=n||down){clearInterval(iv);return}go(k)},120)},{threshold:.5});io.observe(box)}});
  // promo code: copy the code on request
  [].forEach.call(d.querySelectorAll("[data-gb-copy]"),function(b){on(b,"click",function(){var text=b.getAttribute("data-gb-copy")||"",old=b.textContent;function done(){b.textContent=b.getAttribute("data-done")||old;setTimeout(function(){b.textContent=old},1800)}
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,function(){});else{var ta=d.createElement("textarea");ta.value=text;ta.style.position="fixed";ta.style.opacity="0";d.body.appendChild(ta);ta.select();try{d.execCommand("copy");done()}catch(e){}ta.remove()}})});
  // post strip: previous / next buttons for the swipe row (it scrolls on its own without them)
  [].forEach.call(d.querySelectorAll("[data-gb-strip]"),function(box){var tr=box.querySelector("[data-gb-track]")||box.querySelector(".gb-ps-track");if(!tr)return;var pv=d.createElement("button"),nx=d.createElement("button");pv.type=nx.type="button";pv.className="gb-ps-btn gb-ps-prev";nx.className="gb-ps-btn gb-ps-next";pv.textContent="‹";nx.textContent="›";pv.setAttribute("aria-label",box.getAttribute("data-prev")||"Previous");nx.setAttribute("aria-label",box.getAttribute("data-next")||"Next");
    var rm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;function step(dir){var w=tr.clientWidth*0.8*(getComputedStyle(tr).direction==="rtl"?-1:1);tr.scrollBy({left:dir*w,behavior:rm?"auto":"smooth"})}
    function ui(){var max=tr.scrollWidth-tr.clientWidth-2,x=Math.abs(tr.scrollLeft);pv.disabled=x<=2;nx.disabled=x>=max}
    on(pv,"click",function(){step(-1)});on(nx,"click",function(){step(1)});on(tr,"scroll",ui);on(window,"resize",ui);box.appendChild(pv);box.appendChild(nx);ui()});
  // before / after slider: the divider follows the range input (mouse, touch and keyboard)
  [].forEach.call(d.querySelectorAll("[data-gb-compare]"),function(box){var r=box.querySelector(".gb-ic-range");if(!r)return;function set(){box.style.setProperty("--gb-pos",r.value+"%")}on(r,"input",set);set();var drag=false;function at(e){var b=box.getBoundingClientRect(),x=(e.clientX-b.left)/b.width;if(getComputedStyle(box).direction==="rtl")x=1-x;r.value=Math.max(0,Math.min(100,Math.round(x*100)));set()}on(box,"pointerdown",function(e){drag=true;at(e);try{box.setPointerCapture(e.pointerId)}catch(x){}});on(box,"pointermove",function(e){if(drag)at(e)});on(box,"pointerup",function(){drag=false});on(box,"pointercancel",function(){drag=false})});

  // calculator: recompute each result from the inputs (a small formula reader, never eval)
  function gbCalc(expr,vars){${CALC_BODY}}
  [].forEach.call(d.querySelectorAll("[data-gb-calc]"),function(box){
    var ins=box.querySelectorAll("[data-var]"),outs=box.querySelectorAll(".gb-calc-o");
    function run(){var vars={};[].forEach.call(ins,function(el){var n=parseFloat(el.value);vars[el.getAttribute("data-var")]=isNaN(n)?NaN:n;var o=el.parentNode.querySelector(".gb-calc-v");if(o)o.textContent=(el.getAttribute("data-pre")||"")+el.value+(el.getAttribute("data-suf")||"")});
      [].forEach.call(outs,function(p){var v=gbCalc(p.getAttribute("data-formula"),vars),el=p.querySelector(".gb-calc-ov"),dec=parseInt(p.getAttribute("data-dec")||"0",10);
        el.textContent=v===null?"\u2014":(p.getAttribute("data-pre")||"")+v.toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec})+(p.getAttribute("data-suf")||"")})}
    [].forEach.call(ins,function(el){on(el,"input",run);on(el,"change",run)});run()});
  // package builder: running total and summary; a mailto: hand-off gets the summary as its message
  [].forEach.call(d.querySelectorAll("[data-gb-pkg]"),function(box){
    var items=[].slice.call(box.querySelectorAll(".gb-pkg-i input")),tot=box.querySelector(".gb-pkg-tv"),sum=box.querySelector(".gb-pkg-sum"),pre=box.getAttribute("data-pre")||"",suf=box.getAttribute("data-suf")||"",dec=parseInt(box.getAttribute("data-dec")||"0",10),link=box.querySelector("[data-gb-quote]"),copy=box.querySelector(".gb-pkg-copy"),base=link?link.getAttribute("href")||"":"",text="";
    function withBody(base,t){var q=base.indexOf("?"),h=q<0?base:base.slice(0,q),rest=q<0?"":base.slice(q+1),parts=rest?rest.split("&").filter(function(x){return x.toLowerCase().indexOf("body=")!==0}):[];if(t)parts.push("body="+encodeURIComponent(t).replace(/%0A/g,"%0D%0A"));return h+(parts.length?"?"+parts.join("&"):"")}
    function money(n){return pre+n.toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec})+suf}
    function run(){var t=0,lines=[];sum.textContent="";items.forEach(function(el){var on=el.checked;el.parentNode.classList.toggle("is-on",on);if(!on)return;var p=parseFloat(el.getAttribute("data-price"))||0;t+=p;lines.push(el.getAttribute("data-label")+" ("+money(p)+")");var li=d.createElement("li");li.appendChild(d.createTextNode(el.getAttribute("data-label")+" "));var sp=d.createElement("span");sp.className="gb-muted";sp.textContent=money(p);li.appendChild(sp);sum.appendChild(li)});
      tot.textContent=money(t);text=lines.length?lines.join("\\n")+"\\n"+box.getAttribute("data-total-label")+": "+money(t):"";
      if(link&&/^mailto:/i.test(base))link.setAttribute("href",withBody(base,text))}
    items.forEach(function(el){on(el,"change",run)});run();
    if(copy&&navigator.clipboard&&navigator.clipboard.writeText){copy.hidden=false;var label=copy.textContent;on(copy,"click",function(){navigator.clipboard.writeText(text).then(function(){copy.textContent=copy.getAttribute("data-copied");setTimeout(function(){copy.textContent=label},1600)}).catch(function(){})})}});
  // study deck: flip, got it / again (missed cards come round again), shuffle, restart; arrow keys answer
  [].forEach.call(d.querySelectorAll("[data-gb-deck]"),function(box){
    var lis=[].slice.call(box.querySelectorAll(".gb-sd-li")),cards=lis.map(function(li,i){return{i:i,q:li.querySelector(".gb-sd-q").textContent,a:li.querySelector(".gb-sd-a").textContent}});if(!cards.length)return;
    function S(k){return box.getAttribute("data-s-"+k)||""}
    var list=box.querySelector(".gb-sd-list"),ui=d.createElement("div"),msg=d.createElement("p"),queue,missed,known,total=cards.length,back=false,btns={};ui.className="gb-sd-ui";msg.className="gb-sd-live-msg gb-sr";msg.setAttribute("aria-live","polite");list.hidden=true;box.classList.add("gb-sd-live");box.appendChild(msg);box.appendChild(ui);
    function el(tag,cls,txt){var e=d.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;if(tag==="button")e.type="button";return e}
    function start(shuffle,focus){queue=cards.slice();if(shuffle){for(var i=queue.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=queue[i];queue[i]=queue[j];queue[j]=t}}missed={};known=0;back=false;draw(focus)}
    function draw(focus){ui.textContent="";btns={};
      if(!queue.length){var dm=S("done").split("{total}").join(total).split("{again}").join(Object.keys(missed).length);msg.textContent=dm;ui.appendChild(el("p","gb-sd-done",dm));var r=el("button","gb-btn gb-sd-restart",S("restart"));on(r,"click",function(){start(false,true)});ui.appendChild(r);if(focus)r.focus();return}
      var c=queue[0],pt=S("card").split("{n}").join(known+1).split("{total}").join(total),prog=el("p","gb-sd-prog",pt),bar=el("div","gb-sd-bar"),fill=el("span","gb-sd-fill");msg.textContent=pt;fill.style.inlineSize=(known/total*100)+"%";bar.appendChild(fill);
      var card=el("button","gb-sd-card"+(back?" is-back":""));var face=el("span","gb-sd-face",back?c.a:c.q),hint=el("span","gb-sd-hint",S("flip"));hint.setAttribute("aria-hidden","true");card.appendChild(face);card.appendChild(hint);card.setAttribute("aria-label",S("flip")+": "+(back?c.a:c.q));on(card,"click",function(){back=!back;draw(true)});
      var row=el("div","gb-sd-row"),ag=el("button","gb-btn gb-btn-ghost",S("again")),gt=el("button","gb-btn",S("got"));btns.again=ag;btns.got=gt;
      on(ag,"click",function(){missed[c.i]=1;queue.push(queue.shift());back=false;draw(true)});on(gt,"click",function(){known++;queue.shift();back=false;draw(true)});row.appendChild(ag);row.appendChild(gt);
      var tools=el("div","gb-sd-tools"),sh=el("button","gb-sd-link",S("shuffle")),rs=el("button","gb-sd-link",S("restart"));on(sh,"click",function(){start(true,true)});on(rs,"click",function(){start(false,true)});tools.appendChild(sh);tools.appendChild(rs);
      [prog,bar,card,row,tools].forEach(function(n){ui.appendChild(n)});if(focus)card.focus()}
    on(box,"keydown",function(e){if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.repeat)return;if(e.target.closest&&e.target.closest(".gb-sd-link"))return;if(e.key==="ArrowRight"&&btns.got){e.preventDefault();btns.got.click()}else if(e.key==="ArrowLeft"&&btns.again){e.preventDefault();btns.again.click()}});
    start(false,false)});
  // surprise me: jump to a random post from the pool, never the page you are on
  [].forEach.call(d.querySelectorAll("[data-gb-surprise]"),function(box){
    var go=box.querySelector("[data-gb-go]"),links=[].slice.call(box.querySelectorAll(".gb-sp-list a"));if(!go||!links.length)return;
    on(go,"click",function(e){if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button)return;var here=location.pathname,pool=links.filter(function(a){return a.pathname!==here});if(!pool.length)return;e.preventDefault();location.href=pool[Math.floor(Math.random()*pool.length)].href})});
  // find-your-fit quiz: one question at a time, the result with the most picks wins (ties go to the first)
  [].forEach.call(d.querySelectorAll("[data-gb-quiz]"),function(q){
    var qs=[].slice.call(q.querySelectorAll(".gb-quiz-q")),rs=[].slice.call(q.querySelectorAll(".gb-quiz-r")),again=q.querySelector(".gb-quiz-again"),bar=q.querySelector(".gb-quiz-bar"),fill=q.querySelector(".gb-quiz-fill"),step=q.querySelector(".gb-quiz-step"),picks=[],at=0;
    q.classList.add("gb-quiz-live");
    function show(focus){qs.forEach(function(x,i){x.hidden=i!==at});rs.forEach(function(r){r.hidden=true});again.hidden=true;bar.hidden=false;step.hidden=false;fill.style.inlineSize=(at/qs.length*100)+"%";step.textContent=q.getAttribute("data-q")+" "+(at+1)+" "+q.getAttribute("data-of")+" "+qs.length;if(focus){var f=qs[at].querySelector(".gb-quiz-a");if(f)f.focus()}}
    function finish(){qs.forEach(function(x){x.hidden=true});bar.hidden=true;step.hidden=true;var n={},best=0,win=1;picks.forEach(function(p){n[p]=(n[p]||0)+1});for(var k=1;k<=rs.length;k++){if((n[k]||0)>best){best=n[k];win=k}}
      rs.forEach(function(r,i){r.hidden=i+1!==win});again.hidden=false;var h=rs[win-1];if(h){h.setAttribute("tabindex","-1");h.focus()}}
    qs.forEach(function(x){[].forEach.call(x.querySelectorAll(".gb-quiz-a"),function(a){a.setAttribute("role","button");a.setAttribute("tabindex","0");
      function pick(){picks.push(parseInt(a.getAttribute("data-r"),10));at++;if(at>=qs.length)finish();else show(true)}
      on(a,"click",pick);on(a,"keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();pick()}})})});
    on(again,"click",function(){picks=[];at=0;show(true)});show()});
  // share bar: copy the address of the page
  [].forEach.call(d.querySelectorAll("[data-gb-copylink]"),function(b){on(b,"click",function(){var u=location.href.split("#")[0],note=b.closest(".gb-sh")&&b.closest(".gb-sh").querySelector(".gb-sh-note");
    function done(){b.className+=" gb-sh-done";if(note)note.textContent=b.getAttribute("data-done")||"";setTimeout(function(){b.className=b.className.replace(" gb-sh-done","")},2000)}
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u).then(done,function(){});else{var ta=d.createElement("textarea");ta.value=u;ta.style.position="fixed";ta.style.opacity="0";d.body.appendChild(ta);ta.select();try{d.execCommand("copy");done()}catch(e){}ta.remove()}})});
  // inline table of contents: built from the headings of the post body
  [].forEach.call(d.querySelectorAll("[data-gb-itoc]"),function(box){var art=d.querySelector(".gb-prose")||d.querySelector("article");if(!art)return;var sub=box.getAttribute("data-sub")==="1",min=+box.getAttribute("data-min")||3,hs=[].slice.call(art.querySelectorAll(sub?"h2,h3":"h2")),list=box.querySelector("[data-gb-itoc-list]");
    if(hs.length<min)return;var used={};hs.forEach(function(h){var base=h.id||h.textContent.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"section",id=base,n=2;while(used[id]){id=base+"-"+n++}used[id]=1;h.id=id;
      var li=d.createElement("li"),a=d.createElement("a");if(h.tagName==="H3")li.className="gb-itoc-sub";a.href="#"+id;a.textContent=h.textContent;li.appendChild(a);list.appendChild(li)});box.hidden=false});
  // table-of-contents box (post sidebar): built from the article's headings, highlights the one being read, scrolls on its own
  d.querySelectorAll("[data-gb-toc-box]").forEach(function(box){
    var lay=box.closest(".gb-post-layout"),art=lay&&lay.querySelector("article"),list=box.querySelector("[data-gb-toc-list]");
    var hs=art?[].slice.call(art.querySelectorAll("h2,h3")):[];
    if(!hs.length){box.hidden=true;return}
    var used={},links=[];
    hs.forEach(function(h){var base=h.id||h.textContent.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"section",id=base,n=2;while(used[id]){id=base+"-"+n++}used[id]=1;h.id=id;
      var li=d.createElement("li"),a=d.createElement("a");if(h.tagName==="H3")li.className="gb-toc-sub";a.href="#"+id;a.textContent=h.textContent;li.appendChild(a);list.appendChild(li);links.push(a)});
    var mode=box.dataset.phone||"fold",mq=matchMedia("(max-width:720px)");
    function layout(){if(mq.matches){if(mode==="hide"){box.hidden=true}else{box.hidden=false;box.open=(mode==="open")}}else{box.hidden=false;box.open=true}}
    layout();if(mq.addEventListener)mq.addEventListener("change",layout);
    var tick=false,cur=-1;
    function spy(){tick=false;var i=0;for(var k=0;k<hs.length;k++){if(hs[k].getBoundingClientRect().top<=140)i=k;else break}
      if(i===cur)return;if(cur>=0)links[cur].removeAttribute("aria-current");cur=i;links[i].setAttribute("aria-current","true");
      var a=links[i];if(a.offsetTop<list.scrollTop||a.offsetTop+a.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=Math.max(0,a.offsetTop-list.clientHeight/2)}
    function sched(){if(!tick){tick=true;requestAnimationFrame(spy)}}
    on(window,"scroll",sched,{passive:true});on(window,"resize",sched);spy()});

  // a sticky sidebar stays in view below a sticky header; one taller than the screen scrolls until its bottom shows, then stays pinned
  var hdr=d.querySelector(".gb-header.gb-sticky");
  function hdrH(){if(!hdr)return 0;var c=getComputedStyle(hdr);return hdr.getBoundingClientRect().height+(parseFloat(c.top)||0)}
  function setHdr(){d.documentElement.style.setProperty("--gb-hdr",hdrH()+"px")}
  if(hdr){setHdr();on(window,"resize",setHdr);on(window,"load",setHdr)}
  d.querySelectorAll(".gb-sticky-side .gb-sidebar,[class*='-sticky']>aside,.gb-sst-side,.gb-fqs-side").forEach(function(sb){
    function fit(){var top=hdrH()+20,h=sb.getBoundingClientRect().height;if(h>innerHeight-top-16)top=innerHeight-h-16;sb.style.setProperty("--gb-sb-top",top+"px")}
    fit();on(window,"resize",fit);on(window,"load",fit);sb.querySelectorAll("details").forEach(function(x){on(x,"toggle",fit)});
    if(window.ResizeObserver)new ResizeObserver(fit).observe(sb)});

  // "Load more" / infinite scroll for post feeds (the <noscript> page links remain the no-JS fallback)
  d.querySelectorAll("[data-gb-more]").forEach(function(btn){
    var feed=btn.parentNode.previousElementSibling;if(!feed||!feed.hasAttribute("data-gb-feed"))return;
    var feeds=[].slice.call(d.querySelectorAll("[data-gb-feed]")),idx=feeds.indexOf(feed),busy=false;var inf=btn.hasAttribute("data-infinite");function near(){var q=btn.getBoundingClientRect();return q.top<innerHeight+400}
    btn.hidden=false;
    function load(){
      var next=btn.dataset.next;if(busy||!next)return;var u;try{u=new URL(next,location.href)}catch(e){return}
      if(u.origin!==location.origin)return;busy=true;btn.disabled=true;
      fetch(u.href,{credentials:"same-origin"}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(h){
        var doc=new DOMParser().parseFromString(h,"text/html"),src=doc.querySelectorAll("[data-gb-feed]")[idx];if(!src)throw 0;
        [].slice.call(src.children).forEach(function(li){if(li.tagName!=="LI")return;li.querySelectorAll("script").forEach(function(x){x.remove()});feed.appendChild(d.importNode(li,true))});
        var nb=doc.querySelectorAll("[data-gb-more]")[idx];
        if(nb&&nb.dataset.next){btn.dataset.next=nb.dataset.next;btn.disabled=false;busy=false;if(btn._sched)btn._sched()}else{btn.parentNode.removeChild(btn)}
      }).catch(function(){btn.disabled=false;busy=false;
        // the editor preview has no next page to fetch: show a sample batch so Load more can be judged
        if(btn.hasAttribute("data-gb-demo")){var dn=(+btn.dataset.demo||0)+1;btn.dataset.demo=dn;[].slice.call(feed.children).slice(0,6).forEach(function(li){feed.appendChild(li.cloneNode(true))});if(dn>=2)btn.parentNode.removeChild(btn);if(btn._sched)btn._sched();return}
        btn.textContent=S("sMore","Load more")+" ↻"})}
    on(btn,"click",load);
    // infinite scroll: check on every scroll/resize (one check per frame) and after each load, so it can never stall
    var tick=false;function check(){tick=false;if(inf&&btn.isConnected&&!busy&&near())load()}function sched(){if(inf&&!tick){tick=true;requestAnimationFrame(check)}}
    if(inf){on(window,"scroll",sched,{passive:true});on(window,"resize",sched);sched()}
    btn._sched=sched});

  // lightbox for galleries: full-size, swipeable, keyboard and screen-reader friendly
  d.querySelectorAll("[data-gb-lightbox]").forEach(function(g){
    var links=[].slice.call(g.querySelectorAll("a[data-gb-lb]")),box=null,cur=0,from=null,sx=null;
    if(!links.length)return;
    function rtl(){return getComputedStyle(r).direction==="rtl"}
    function show(i){cur=(i+links.length)%links.length;var a=links[cur],im=a.querySelector("img");
      box.querySelector("img").src=a.href;box.querySelector("img").alt=im?im.alt:"";var fc=box.querySelector("figcaption");fc.textContent=im&&im.alt?im.alt:"";if(a.dataset.credit){var sm=d.createElement("small");sm.style.display="block";sm.style.opacity=".8";sm.textContent=a.dataset.credit;fc.appendChild(sm)}
      [links[(cur+1)%links.length],links[(cur-1+links.length)%links.length]].forEach(function(n){var pi=new Image();pi.src=n.href})}
    function close(){if(!box)return;box.remove();box=null;B.style.overflow="";d.removeEventListener("keydown",key,true);if(from)from.focus()}
    function key(e){
      if(e.key==="Escape"){e.preventDefault();close();return}
      var ar=e.key==="ArrowRight",al=e.key==="ArrowLeft";if(ar||al){e.preventDefault();show(cur+((ar!==rtl())?1:-1));return}
      if(e.key==="Tab"){var f=[].slice.call(box.querySelectorAll("button"));var i=f.indexOf(d.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}}
    function open(i,trigger){
      from=trigger;box=d.createElement("div");box.className="gb-lightbox";box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label",S("sViewer","Image viewer"));
      box.innerHTML='<button type="button" class="gb-lb-btn gb-lb-close"></button><button type="button" class="gb-lb-btn gb-lb-prev"></button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="gb-lb-btn gb-lb-next"></button>';
      var c=box.querySelector(".gb-lb-close"),pv=box.querySelector(".gb-lb-prev"),nx=box.querySelector(".gb-lb-next");
      c.textContent="✕";c.setAttribute("aria-label",S("sClose","Close"));pv.textContent="‹";pv.setAttribute("aria-label",S("sPrev","Previous"));nx.textContent="›";nx.setAttribute("aria-label",S("sNext","Next"));
      if(links.length<2){pv.hidden=true;nx.hidden=true}
      on(c,"click",close);on(pv,"click",function(){show(cur-1)});on(nx,"click",function(){show(cur+1)});
      on(box,"click",function(e){if(e.target===box)close()});
      on(box,"touchstart",function(e){sx=e.touches[0].clientX},{passive:true});
      on(box,"touchend",function(e){if(sx===null)return;var dx=e.changedTouches[0].clientX-sx;sx=null;if(Math.abs(dx)>50)show(cur+((dx<0)!==rtl()?1:-1))},{passive:true});
      d.addEventListener("keydown",key,true);B.style.overflow="hidden";B.appendChild(box);show(i);c.focus()}
    links.forEach(function(a,i){on(a,"click",function(e){if(e.ctrlKey||e.metaKey||e.shiftKey||e.button===1)return;e.preventDefault();open(i,a)})})});

  // forms and waitlists (the editor's public endpoint)
  d.querySelectorAll("[data-gb-form]").forEach(function(f){
    var msg=f.querySelector(".gb-form-msg"),btn=f.querySelector("button[type=submit]");
    function show(t,err){msg.textContent=t;msg.hidden=false;msg.className="gb-form-msg"+(err?" err":"")}
    on(f,"submit",function(e){e.preventDefault();btn.disabled=true;var data={};new FormData(f).forEach(function(v,k){data[k]=v});
      fetch(f.action,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(data)})
        .then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})})
        .then(function(x){btn.disabled=false;if(x.ok){if(f.dataset.redirect){location.href=f.dataset.redirect;return}f.reset();f.classList.add("sent");show((x.j.message||f.dataset.success)+(x.j.position&&f.hasAttribute("data-position")?" You are number "+x.j.position+" in line.":""),false)}else show((x.j&&x.j.error)||"Something went wrong. Please try again.",true)})
        .catch(function(){btn.disabled=false;show("Could not send. Please try again.",true)})})});
  d.querySelectorAll("[data-gb-count]").forEach(function(el){fetch(el.dataset.countUrl,{headers:{Accept:"application/json"}}).then(function(r){return r.json()}).then(function(j){if(typeof j.count==="number"){el.textContent=j.count.toLocaleString();var q=el.closest(".gb-count");if(q)q.hidden=false}}).catch(function(){})});

  // scroll reveal
  var rv=d.querySelectorAll(".gb-reveal-fade,.gb-reveal-up");
  if(rv.length&&"IntersectionObserver" in window&&!matchMedia("(prefers-reduced-motion: reduce)").matches){r.classList.add("gb-js");var io2=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("gb-in");io2.unobserve(e.target)}})},{threshold:.1});rv.forEach(function(el){io2.observe(el)})}
})();
`;
