import type { DesignSystem } from "./model.ts";
import { safeCss } from "./util.ts";

const SPACING = { compact: "3rem", normal: "5rem", relaxed: "7rem" } as const;
const SHADOW = { none: "none", soft: "0 1px 3px rgba(0,0,0,.08),0 4px 16px rgba(0,0,0,.06)", strong: "0 8px 30px rgba(0,0,0,.18)" } as const;
const BTN = { sm: ".4rem .9rem;font-size:.85rem", md: ".65rem 1.3rem;font-size:1rem", lg: ".9rem 1.8rem;font-size:1.1rem" } as const;

/** CSS custom-property tokens. `brandExpr` is the brand value (a Handlebars expr for the Ghost custom setting). */
export function tokensCss(d: DesignSystem, brandExpr: string): string {
  const dark = `--gb-bg:${d.dark.bg};--gb-text:${d.dark.text};--gb-muted:${d.dark.muted};--gb-surface:${d.dark.surface};--gb-line:rgba(255,255,255,.12)`;
  return `:root{--gb-brand:${brandExpr};--gb-bg:${d.bg};--gb-text:${d.text};--gb-muted:${d.muted};--gb-surface:${d.surface};--gb-line:rgba(0,0,0,.1);
--gb-font-h:${d.fontHeading};--gb-font-b:${d.fontBody};--gb-radius:${d.radius}px;--gb-shadow:${SHADOW[d.shadow]};--gb-space:${SPACING[d.spacing]};--gb-page:72rem;--gb-wide:64rem;--gb-narrow:44rem;
--gb-on-brand:#fff;color-scheme:light dark}
@supports (color:oklch(from red l c h)){:root{--gb-on-brand:oklch(from var(--gb-brand) clamp(0,(0.68 - l) * 1000,1) 0 0)}}
${d.darkMode === "off" ? "" : `:root[data-theme=dark]{${dark}}${d.darkMode === "auto" || d.darkMode === "toggle" ? `@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${dark}}}` : ""}`}`;
}

/** Primitives used by several sections. They MUST live here, not in one section's CSS: section CSS is only emitted when that section is on a page. */
const SHARED_CSS = `.gb-form-box{display:flex;flex-direction:column;gap:1rem}.gb-field{display:flex;flex-direction:column;gap:.3rem}.gb-field label{font-weight:500}.gb-req{color:var(--gb-brand)}
.gb-field input,.gb-field textarea,.gb-field select{font:inherit;padding:.65rem .8rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg);color:var(--gb-text);width:100%}.gb-field input:focus-visible,.gb-field textarea:focus-visible,.gb-field select:focus-visible{outline:2px solid var(--gb-brand);outline-offset:1px}
.gb-check label{display:flex;gap:.5rem;align-items:center;font-weight:400}.gb-check input{width:auto}.gb-hp{position:absolute!important;inset-inline-start:-9999px;width:1px;height:1px;overflow:hidden}.gb-form-msg{margin:0;padding:.6rem .8rem;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-form-msg.err{color:#b91c1c}.gb-form-box.sent .gb-field,.gb-form-box.sent .gb-btn{display:none}
.gb-title{font-size:2rem;margin:0 0 2rem;font-family:var(--gb-font-h)}.gb-align-center{text-align:center;align-items:center}.gb-align-center .gb-btn-row{justify-content:center}
.gb-hero-title{font-size:clamp(2rem,5vw,3.75rem);line-height:1.1;margin:.25rem 0}.gb-lead{font-size:1.2rem;color:var(--gb-muted);max-width:42rem;margin:1rem auto}.gb-align-left .gb-lead{margin-inline:0}
.gb-hero-img{max-width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-eyebrow{color:var(--gb-brand);font-weight:600;text-transform:uppercase;letter-spacing:.08em;font-size:.8rem;margin:0}
.gb-grid{display:grid;gap:1.25rem;list-style:none;margin:0;padding:0}.gb-cols-2{grid-template-columns:repeat(2,1fr)}.gb-cols-3{grid-template-columns:repeat(3,1fr)}.gb-cols-4{grid-template-columns:repeat(4,1fr)}
.gb-card{background:var(--gb-surface);padding:1.5rem;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-card h3{margin:.5rem 0}.gb-card p{margin:0;color:var(--gb-muted)}.gb-icon{font-size:1.6rem}
.gb-meta{color:var(--gb-muted);font-size:.85rem}.gb-cta{text-align:center;padding:3rem 1rem}.gb-cta p{color:var(--gb-muted)}
.gb-badge{background:var(--gb-brand);color:var(--gb-on-brand);font-size:.75rem;padding:.2rem .6rem;border-radius:99px}
@media(max-width:720px){.gb-grid{grid-template-columns:1fr!important}}`;

export function baseCss(d: DesignSystem): string {
  const b = d.button;
  const hover = b.hover === "lift" ? ".gb-btn:hover{transform:translateY(-2px);box-shadow:var(--gb-shadow)}" : b.hover === "zoom" ? ".gb-btn:hover{transform:scale(1.04)}" : "";
  return `*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--gb-bg);color:var(--gb-text);font-family:var(--gb-font-b);line-height:1.6}
h1,h2,h3,h4{font-family:var(--gb-font-h);line-height:1.2}img{max-width:100%;height:auto}a{color:var(--gb-brand)}
.gb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.gb-muted{color:var(--gb-muted)}
.gb-main{min-height:60vh}
${SHARED_CSS}
.gb-section{padding-block:var(--gb-pt,var(--gb-space)) var(--gb-pb,var(--gb-space));padding-inline:1.25rem}
.gb-section .gb-inner{margin-inline:auto}.gb-w-narrow .gb-inner{max-width:var(--gb-narrow)}.gb-w-normal .gb-inner{max-width:var(--gb-page)}.gb-w-wide .gb-inner{max-width:90rem}.gb-w-full{padding-inline:0}.gb-w-full .gb-inner{max-width:none}
.gb-bg-surface{background:var(--gb-surface)}.gb-bg-brand{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-bg-brand .gb-lead,.gb-bg-brand .gb-meta,.gb-bg-brand p{color:inherit}
.gb-bg-gradient{background:linear-gradient(135deg,var(--gb-brand),color-mix(in srgb,var(--gb-brand) 40%,var(--gb-bg)));color:var(--gb-on-brand)}.gb-bg-gradient .gb-lead,.gb-bg-gradient p{color:inherit}
.gb-btn{display:inline-block;padding:${BTN[b.size]};font-weight:${b.weight};${b.uppercase ? "text-transform:uppercase;letter-spacing:.04em;" : ""}background:var(--gb-brand);color:var(--gb-on-brand);border:2px solid var(--gb-brand);border-radius:var(--gb-radius);text-decoration:none;cursor:pointer;transition:transform .15s,box-shadow .15s,filter .15s}
.gb-btn:hover{filter:brightness(1.08)}.gb-btn:focus-visible{outline:3px solid var(--gb-text);outline-offset:2px}${hover}
.gb-btn-ghost{background:transparent;color:var(--gb-brand)}.gb-btn-row{display:flex;flex-wrap:wrap;gap:.75rem}
.gb-bg-brand .gb-btn,.gb-bg-gradient .gb-btn{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}
@media(max-width:720px){.gb-hide-phone{display:none!important}}@media(min-width:721px){.gb-hide-desktop{display:none!important}}
.gb-js .gb-reveal-fade:not(.gb-in),.gb-js .gb-reveal-up:not(.gb-in){opacity:0}.gb-js .gb-reveal-up:not(.gb-in){transform:translateY(24px)}.gb-reveal-fade,.gb-reveal-up{transition:opacity .6s ease,transform .6s ease}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}.gb-js .gb-reveal-fade:not(.gb-in),.gb-js .gb-reveal-up:not(.gb-in){opacity:1;transform:none}}
${safeCss(d.customCss)}`;
}
