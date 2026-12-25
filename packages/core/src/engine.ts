import { usesRecommendations } from "./recommendations.ts";
import { PAGE_TEMPLATE, PAGE_TYPES, DEFAULT_STRINGS, isCustomPage, type PageType, type Theme, type Section, type DesignSystem } from "./model.ts";
import { getDef, defaultsFor } from "./registry.ts";
import type { RenderCtx } from "./sections/types.ts";
import { baseCss, tokensCss } from "./css.ts";
import { onBrandColor } from "./contrast.ts";
import { esc, url } from "./util.ts";
import { imageInfo } from "./imgsize.ts";
import { MAIN_JS } from "./mainJs.ts";
import { transformSync } from "esbuild";

export type Files = Map<string, string | Uint8Array>;
export interface AssetInfo { bytes: Uint8Array; ext: string; credit?: string }
export interface BuildOptions {
  /** Resolve an asset:<hash>.<ext> reference. Return undefined if missing. */
  assets?: (file: string) => AssetInfo | undefined;
  preview?: boolean;
  /** The routes file will be applied to the site: its custom routes (/site.webmanifest/) exist and the feed moves to /blog/rss/. Default false (export, preview): no link to a route that may not exist. */
  routesApplied?: boolean;
  /** The live routes file has the /site.webmanifest/ route. Defaults to `routesApplied`; false when routes were applied by an earlier deploy that did not have it (the manifest link would 404). */
  manifestRouted?: boolean;
  /** Public base URL of this editor, used by forms/waitlists on the deployed site. "" = same origin (preview). */
  formEndpoint?: string;
  /** Site-wide CAPTCHA setup (default provider and public site keys). Without it every form is unprotected. */
  captcha?: import("./sections/types.ts").CaptchaBuild;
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
    const out = def.render(settings, ctx, s.id).replaceAll('href="/rss/"', `href="${ctx.feedPath ?? "/rss/"}"`);
    if (out.includes("{{#post}}")) usesPost = true;
    html += out + "\n"; if (def.css) css.add(def.css);
    const more = def.cssFor?.(settings); if (more) css.add(more);
  }
  return { html, css, usesPost };
}

export function buildTheme(theme: Theme, opts: BuildOptions = {}): BuildResult {
  const files: Files = new Map(); const warnings: string[] = [];
  const usedAssets = new Set<string>();
  const strings = { ...DEFAULT_STRINGS, ...theme.strings };
  const ctx: RenderCtx = {
    design: theme.design, preview: !!opts.preview, feedPath: opts.routesApplied ? "/blog/rss/" : "/rss/", page: "home", formEndpoint: opts.formEndpoint ?? (opts.preview ? "" : undefined), captcha: opts.captcha,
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
    if (used) warnings.push("This theme has a form or waitlist, but the editor has no public URL configured (set VESTMENT_PUBLIC_URL). Submissions from the deployed site cannot reach the editor until it is set.");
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
${headerHtml.includes('class="gb-logo"') ? '{{#if @site.logo}}<link rel="preload" as="image" href="{{@site.logo}}" fetchpriority="high">{{/if}}\n' : ""}<noscript><style>.gb-header{opacity:1!important;visibility:visible!important;animation:none!important}.gb-nav>ul{animation:none!important;flex-wrap:wrap!important;overflow:visible!important}</style></noscript>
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
  const iconTags = `<meta name="theme-color" content="${brandVar}">\n{{#if @site.icon}}<link rel="apple-touch-icon" href="{{@site.icon}}">{{/if}}${ic.svg === "monogram" ? `\n<link rel="icon" type="image/svg+xml" href="{{asset "icon.svg"}}">` : ""}${ic.webManifest && (opts.manifestRouted ?? opts.routesApplied) ? `\n<link rel="manifest" href="/site.webmanifest/">` : ""}`;
  const missingMeta = !opts.preview && ctx.formEndpoint ? `<meta name="gb-missing" content="${ctx.formEndpoint.replace(/[^\w:/.\-]/g, "")}/e/missing">\n` : "";
  // Ghost writes a meta description for a tag, author or blog page only when one is set there (an author falls back to the bio). Without one the SEO audit reports it on every such page, so the theme adds a plain default; a real description always wins. It is written for every page that is not the home page, a post, a page or the error page (rather than naming the listing contexts), so a collection route such as /blog/ is covered whatever context Ghost gives it.
  const fallbackDesc = opts.preview ? "" : `{{#unless meta_description}}{{#is "home, post, page, error"}}{{else}}<meta name="description" content="${esc(ctx.t("Posts and updates"))}: {{meta_title}}">{{/is}}{{/unless}}\n`;
  files.set("default.hbs", def.replace("{{ghost_head}}", `${design.consent.enabled && !opts.preview ? CONSENT_DEFAULT + "\n" : ""}<style>${tokensCss(design, brandVar)}</style>\n${iconTags}\n${missingMeta}${fallbackDesc}{{ghost_head}}`));

  // Images travel with the theme (FR-IMG-06 / NFR-02).
  for (const file of usedAssets) {
    const a = opts.assets?.(file);
    if (a) files.set(`assets/images/${file}`, a.bytes); else warnings.push(`Missing image asset ${file}`);
  }

  const custom: Record<string, unknown> = {};
  if (theme.ghostSettings.includes("brand_color")) custom.brand_color = { type: "color", default: design.brand, group: "site", description: "Main brand colour" };
  files.set("package.json", JSON.stringify({
    name: theme.slug, description: `${theme.name} — built with Vestment`, version: theme.version,
    engines: { ghost: ">=5.0.0" }, license: "MIT",
    author: { name: "Vestment", email: opts.authorEmail ?? "theme@example.com" },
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
