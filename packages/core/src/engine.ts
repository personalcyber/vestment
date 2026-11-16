import { PAGE_TEMPLATE, PAGE_TYPES, DEFAULT_STRINGS, type PageType, type Theme, type Section } from "./model.ts";
import { getDef, defaultsFor } from "./registry.ts";
import type { RenderCtx } from "./sections/types.ts";
import { baseCss, tokensCss } from "./css.ts";
import { esc } from "./util.ts";

export type Files = Map<string, string | Uint8Array>;
export interface AssetInfo { bytes: Uint8Array; ext: string }
export interface BuildOptions {
  /** Resolve an asset:<hash>.<ext> reference. Return undefined if missing. */
  assets?: (file: string) => AssetInfo | undefined;
  preview?: boolean;
  /** Author email for package.json (required by Ghost's validator). */
  authorEmail?: string;
}
export interface BuildResult { files: Files; warnings: string[] }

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
    design: theme.design, preview: !!opts.preview, page: "home",
    t: (k) => strings[k] ?? k,
    img(ref) {
      const r = String(ref ?? "");
      const m = ASSET_RE.exec(r);
      if (m) { usedAssets.add(m[1]); return `{{asset "images/${m[1]}"}}`; }
      if (/^https?:\/\//i.test(r) || r.startsWith("/") || r.startsWith("data:image/")) return esc(r);
      return "";
    },
  };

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
  for (const p of PAGE_TYPES) {
    const pctx: RenderCtx = { ...ctx, page: p };
    let { html, css, usesPost } = renderSections(theme, sectionsFor(p), pctx);
    if ((p === "post" || p === "page") && !usesPost) {
      // Ghost requires a {{#post}} block in post/page templates: guarantee it (NFR-03).
      const fb = getDef("post-content"); html += fb.render(fb.schema.parse({}), pctx, undefined); css.add(fb.css ?? "");
      warnings.push(`${p}: no section renders the post body; a Post content section was added automatically.`);
    }
    addCss(css);
    files.set(PAGE_TEMPLATE[p], `{{!< default}}\n${html}`);
    void bodyClass;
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
<body class="{{body_class}}">
${headerHtml}
<main class="gb-main">
{{{body}}}
</main>
${footerHtml}
<script src="{{asset "js/main.js"}}" defer></script>
{{ghost_foot}}
${design.footCode}
</body>
</html>
`);

  files.set("assets/css/screen.css", `${baseCss(design)}\n${[...cssParts].join("\n")}\n`);
  files.set("assets/js/main.js", MAIN_JS);
  // Brand colour is a Ghost custom setting so it can be changed later in Ghost Admin without the editor (FR-GH-09).
  // It is applied via a tiny inline override so the static CSS file stays cacheable.
  const brandVar = `{{#if @custom.brand_color}}{{@custom.brand_color}}{{else}}${design.brand}{{/if}}`;
  const def = files.get("default.hbs") as string;
  // Ghost's {{ghost_head}} already adds the favicon <link>; add the Apple touch icon and the browser UI colour from the brand.
  const iconTags = `<meta name="theme-color" content="${brandVar}">\n{{#if @site.icon}}<link rel="apple-touch-icon" href="{{@site.icon}}">{{/if}}`;
  files.set("default.hbs", def.replace("{{ghost_head}}", `<style>${tokensCss(design, brandVar)}</style>\n${iconTags}\n{{ghost_head}}`));

  // Images travel with the theme (FR-IMG-06 / NFR-02).
  for (const file of usedAssets) {
    const a = opts.assets?.(file);
    if (a) files.set(`assets/images/${file}`, a.bytes); else warnings.push(`Missing image asset ${file}`);
  }

  const custom: Record<string, unknown> = {};
  if (theme.ghostSettings.includes("brand_color")) custom.brand_color = { type: "color", default: design.brand, group: "site", description: "Main brand colour" };
  files.set("package.json", JSON.stringify({
    name: theme.slug, description: `${theme.name} — built with Ghost-Editor`, version: theme.version,
    engines: { ghost: ">=5.0.0" }, license: "MIT",
    author: { name: "Ghost-Editor", email: opts.authorEmail ?? "theme@example.com" },
    keywords: ["ghost-theme"],
    config: { posts_per_page: 12, card_assets: true, image_sizes: { xxs: { width: 30 }, xs: { width: 100 }, s: { width: 300 }, m: { width: 600 }, l: { width: 1000 }, xl: { width: 2000 } }, custom },
  }, null, 2));
  files.set("routes.yaml", `routes:\n  /:\n    template: home\n\ncollections:\n  /blog/:\n    permalink: /{slug}/\n    template: index\n\ntaxonomies:\n  tag: /tag/{slug}/\n  author: /author/{slug}/\n`);
  return { files, warnings };
}

const MAIN_JS = `(function(){
  var d=document,r=d.documentElement;
  var rv=d.querySelectorAll(".gb-reveal-fade,.gb-reveal-up");
  if(rv.length&&"IntersectionObserver" in window&&!matchMedia("(prefers-reduced-motion: reduce)").matches){r.classList.add("gb-js");var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("gb-in");io.unobserve(e.target)}})},{threshold:.1});rv.forEach(function(el){io.observe(el)})}
  var t=d.querySelector("[data-gb-theme-toggle]");
  if(t)t.addEventListener("click",function(){var cur=r.getAttribute("data-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var n=cur==="dark"?"light":"dark";r.setAttribute("data-theme",n);try{localStorage.setItem("gb-theme",n)}catch(e){}});
  var m=d.querySelector("[data-gb-menu]"),nav=d.getElementById("gb-nav");
  if(m&&nav)m.addEventListener("click",function(){var o=nav.classList.toggle("open");m.setAttribute("aria-expanded",o)});
  var p=d.querySelector("[data-gb-progress]");
  if(p)addEventListener("scroll",function(){var h=r.scrollHeight-innerHeight;p.style.width=(h>0?Math.min(100,scrollY/h*100):0)+"%"},{passive:true});
  d.querySelectorAll(".gb-prose pre").forEach(function(pre){var b=d.createElement("button");b.className="gb-copy";b.type="button";b.textContent="Copy";
    b.addEventListener("click",function(){navigator.clipboard&&navigator.clipboard.writeText(pre.innerText.replace(/Copy$/,"")).then(function(){b.textContent="Copied";setTimeout(function(){b.textContent="Copy"},1500)})});pre.appendChild(b)});
  var toc=d.querySelector("[data-gb-toc]");
  if(toc){var hs=toc.querySelectorAll("h2,h3");if(hs.length){var ul=d.createElement("ul");ul.className="gb-toc";hs.forEach(function(h){if(!h.id)h.id=h.textContent.toLowerCase().replace(/[^a-z0-9]+/g,"-");var li=d.createElement("li"),a=d.createElement("a");a.href="#"+h.id;a.textContent=h.textContent;li.appendChild(a);ul.appendChild(li)});toc.parentNode.insertBefore(ul,toc)}}
})();
`;
