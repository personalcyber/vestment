import type { DesignSystem } from "./model.ts";
import { safeCss } from "./util.ts";
import { luminance } from "./contrast.ts";

const SPACING = { compact: "3rem", normal: "5rem", relaxed: "7rem" } as const;
const SHADOW = { none: "none", soft: "0 1px 3px rgba(0,0,0,.08),0 4px 16px rgba(0,0,0,.06)", strong: "0 8px 30px rgba(0,0,0,.18)" } as const;
const BTN = { sm: ".4rem .9rem;font-size:.85rem", md: ".65rem 1.3rem;font-size:1rem", lg: ".9rem 1.8rem;font-size:1.1rem" } as const;

/** CSS custom-property tokens. `brandExpr` is the brand value (a Handlebars expr for the Ghost custom setting). */
export function tokensCss(d: DesignSystem, brandExpr: string): string {
  const darkBase = luminance(d.bg) < 0.3; // a theme whose own background is dark lightens brand text instead of darkening it
  const dark = `--gb-bg:${d.dark.bg};--gb-text:${d.dark.text};--gb-muted:${d.dark.muted};--gb-surface:${d.dark.surface};--gb-line:rgba(255,255,255,.12);--gb-link:var(--gb-brand-lift);--gb-ok:#4ade80;--gb-warn:#fbbf24;--gb-bad:#f87171;--gb-info:#60a5fa`;
  return `:root{--gb-brand:${brandExpr};--gb-bg:${d.bg};--gb-text:${d.text};--gb-muted:${d.muted};--gb-surface:${d.surface};--gb-line:rgba(0,0,0,.1);
--gb-font-h:var(--gh-font-heading,${d.fontHeading});--gb-font-b:var(--gh-font-body,${d.fontBody});--gb-radius:${d.radius}px;--gb-shadow:${SHADOW[d.shadow]};--gb-space:${SPACING[d.spacing]};--gb-page:72rem;--gb-wide:64rem;--gb-narrow:44rem;
--gb-on-brand:#fff;--gb-brand-lift:var(--gb-brand);--gb-link:${darkBase ? "var(--gb-brand-lift)" : "var(--gb-brand)"};--gb-ok:#15803d;--gb-warn:#b45309;--gb-bad:#b91c1c;--gb-info:#1d4ed8;color-scheme:light dark}
@supports (color:color-mix(in srgb,red,blue)){:root{--gb-brand-lift:color-mix(in srgb,var(--gb-brand) 60%,#fff)}}
/* Brand-coloured TEXT always stays readable: a pale brand is darkened for links on light pages, a dark brand is lightened on dark pages (buttons keep the exact brand). */
@supports (color:oklch(from red l c h)){:root{--gb-link:${darkBase ? "oklch(from var(--gb-brand) max(l,.78) c h)" : "oklch(from var(--gb-brand) min(l,.52) c h)"};--gb-brand-lift:oklch(from var(--gb-brand) max(l,.78) c h)}}
@supports (color:oklch(from red l c h)){:root{--gb-on-brand:oklch(from var(--gb-brand) clamp(0,(0.68 - l) * 1000,1) 0 0)}}
${d.darkMode === "off" ? "" : `:root[data-theme=dark]{${dark}}${d.darkMode === "auto" || d.darkMode === "toggle" ? `@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${dark}}}` : ""}`}`;
}

/** Primitives used by several sections. They MUST live here, not in one section's CSS: section CSS is only emitted when that section is on a page. */
/** Members subscribe form (Newsletter section and the post sidebar). */
const MEMBERS_FORM_CSS = `.gb-form{display:flex;gap:.5rem;max-width:28rem;margin:1rem auto;flex-wrap:wrap}.gb-form input{flex:1;min-width:12rem;padding:.65rem .8rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg);color:var(--gb-text)}
.gb-ok,.gb-err,.gb-busy{display:none;width:100%;margin:0}.gb-form.success .gb-ok{display:block;color:var(--gb-link)}.gb-form.error .gb-err{display:block;color:var(--gb-bad)}.gb-form.loading .gb-idle{display:none}.gb-form.loading .gb-busy{display:inline}`;
const SHARED_CSS = `.gb-tagpill{display:inline-flex;align-items:center;gap:.4rem;padding-block:.12rem;padding-inline:.5rem .65rem;border-radius:99px;font-size:.8rem;font-weight:600;line-height:1.5;text-decoration:none;color:var(--gb-text);background:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 14%,transparent);border:1px solid color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 55%,transparent)}.gb-tagpill::before{content:"";flex:none;width:.5rem;height:.5rem;border-radius:50%;background:var(--gb-tag,var(--gb-brand))}.gb-tagpill img{flex:none;width:1.15rem;height:1.15rem;border-radius:50%;object-fit:cover;margin-inline-start:-.15rem}.gb-tagpill-i::before{display:none}.gb-tagpill:hover{border-color:var(--gb-tag,var(--gb-brand))}
.gb-form-box{display:flex;flex-direction:column;gap:1rem}.gb-field{display:flex;flex-direction:column;gap:.3rem}.gb-field label{font-weight:500}.gb-req{color:var(--gb-link)}
.gb-field input,.gb-field textarea,.gb-field select{font:inherit;padding:.65rem .8rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg);color:var(--gb-text);width:100%}.gb-field input:focus-visible,.gb-field textarea:focus-visible,.gb-field select:focus-visible{outline:2px solid var(--gb-brand);outline-offset:1px}
.gb-check label{display:flex;gap:.5rem;align-items:center;font-weight:400}.gb-check input{width:auto}.gb-hp{position:absolute!important;inset-inline-start:-9999px;width:1px;height:1px;overflow:hidden}.gb-form-msg{margin:0;padding:.6rem .8rem;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-form-msg.err{color:#b91c1c}.gb-form-box.sent .gb-field,.gb-form-box.sent .gb-btn{display:none}
.gb-title{font-size:calc(2rem*var(--gb-ts,1));margin:0 0 2rem;font-family:var(--gb-font-h)}.gb-align-center{text-align:center;align-items:center}.gb-align-center .gb-btn-row{justify-content:center}
.gb-hero-title{font-size:calc(clamp(2rem,5vw,3.75rem)*var(--gb-ts,1));line-height:1.1;margin:.25rem 0}.gb-lead{font-size:calc(1.2rem*var(--gb-ts,1));color:var(--gb-muted);max-width:42rem;margin:1rem auto}.gb-align-left .gb-lead{margin-inline:0}
.gb-hero-img{max-width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-eyebrow{color:var(--gb-link);font-weight:600;text-transform:uppercase;letter-spacing:.08em;font-size:.8rem;margin:0}
.gb-grid{display:grid;gap:1.25rem;list-style:none;margin:0;padding:0}.gb-cols-2{grid-template-columns:repeat(2,1fr)}.gb-cols-3{grid-template-columns:repeat(3,1fr)}.gb-cols-4{grid-template-columns:repeat(4,1fr)}
.gb-card{background:var(--gb-surface);padding:1.5rem;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-card h3{margin:.5rem 0}.gb-card p{margin:0;color:var(--gb-muted)}.gb-icon{font-size:1.6rem}
.gb-meta{color:var(--gb-muted);font-size:.85rem}.gb-credit{font-size:.75rem;color:var(--gb-muted);margin:.4rem 0 0;text-align:center}.gb-cta{text-align:center;padding:3rem 1rem}.gb-cta p{color:var(--gb-muted)}
.gb-badge{background:var(--gb-brand);color:var(--gb-on-brand);font-size:.75rem;padding:.2rem .6rem;border-radius:99px}
@media(max-width:720px){.gb-grid{grid-template-columns:1fr!important}}`;

const CONSENT_CSS = `.gb-consent{position:fixed;inset-inline:1rem;bottom:1rem;z-index:50;max-width:44rem;margin-inline:auto;display:flex;gap:1rem;align-items:center;flex-wrap:wrap;justify-content:space-between;padding:1rem 1.25rem;background:var(--gb-bg);color:var(--gb-text);border:1px solid var(--gb-line);border-radius:var(--gb-radius);box-shadow:0 8px 30px rgba(0,0,0,.25)}.gb-consent[hidden],.gb-consent-open[hidden]{display:none}.gb-consent-text{margin:0;flex:1 1 18rem;font-size:.95rem}.gb-consent-actions{display:flex;gap:.5rem}.gb-consent-open{position:fixed;inset-inline-start:1rem;bottom:1rem;z-index:40;padding:.3rem .7rem;font:inherit;font-size:.8rem;color:var(--gb-muted);background:var(--gb-bg);border:1px solid var(--gb-line);border-radius:99px;cursor:pointer}`;
export function baseCss(d: DesignSystem): string {
  const b = d.button;
  const hover = b.hover === "lift" ? ".gb-btn:hover{transform:translateY(-2px);box-shadow:var(--gb-shadow)}" : b.hover === "zoom" ? ".gb-btn:hover{transform:scale(1.04)}" : b.hover === "invert" ? ".gb-btn:hover{filter:none;background:transparent;color:var(--gb-link)}.gb-btn-ghost:hover{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-bg-brand .gb-btn:hover,.gb-bg-gradient .gb-btn:hover{background:transparent;color:var(--gb-on-brand)}" : "";
  const btnExtra = `.gb-has-ico{display:inline-flex;align-items:center;justify-content:center;gap:.5em}.gb-ico{width:1.15em;height:1.15em;flex:none;vertical-align:-.2em}.gb-btn-only{padding-inline:.8em}[dir=rtl] .gb-ico-dir{transform:scaleX(-1)}${b.corners === "pill" ? ".gb-btn{border-radius:999px}" : b.corners === "square" ? ".gb-btn{border-radius:0}" : ""}${b.arrow ? ".gb-btn::after{content:\" →\"}[dir=rtl] .gb-btn::after{content:\" ←\"}.gb-loadmore::after,.gb-form-box .gb-btn::after,.gb-has-ico::after{content:none}" : ""}`;
  return `*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--gb-bg);color:var(--gb-text);font-family:var(--gb-font-b);line-height:1.6}
h1,h2,h3,h4{font-family:var(--gb-font-h);line-height:1.2}img{max-width:100%;height:auto}a{color:var(--gb-link)}
.gb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.gb-muted{color:var(--gb-muted)}
.gb-main{min-height:60vh}
${SHARED_CSS}
${MEMBERS_FORM_CSS}
.gb-section{padding-block:var(--gb-pt,var(--gb-space)) var(--gb-pb,var(--gb-space));padding-inline:1.25rem}
.gb-section .gb-inner{margin-inline:auto}.gb-w-narrow .gb-inner{max-width:var(--gb-narrow)}.gb-w-normal .gb-inner{max-width:var(--gb-page)}.gb-w-wide .gb-inner{max-width:90rem}.gb-w-full{padding-inline:0}.gb-w-full .gb-inner{max-width:none}
@media(max-width:720px){.gb-section{padding-block-start:var(--gb-ppt,var(--gb-pt,var(--gb-space)));padding-block-end:var(--gb-ppb,var(--gb-pb,var(--gb-space)))}}
.gb-bg-glow{background:radial-gradient(60rem 28rem at 50% -8%,color-mix(in srgb,var(--gb-brand) 26%,transparent),transparent 70%),var(--gb-bg)}.gb-bg-dots{background:radial-gradient(color-mix(in srgb,var(--gb-text) 16%,transparent) 1px,transparent 1.5px) 0 0/22px 22px,var(--gb-bg)}.gb-bg-grid{background:linear-gradient(var(--gb-line) 1px,transparent 1px) 0 0/32px 32px,linear-gradient(90deg,var(--gb-line) 1px,transparent 1px) 0 0/32px 32px,var(--gb-bg)}
.gb-bg-surface{background:var(--gb-surface)}.gb-bg-brand,.gb-bg-gradient{--gb-text:var(--gb-on-brand);--gb-muted:color-mix(in srgb,var(--gb-on-brand) 90%,transparent);--gb-link:var(--gb-on-brand);--gb-line:color-mix(in srgb,var(--gb-on-brand) 40%,transparent);--gb-surface:color-mix(in srgb,var(--gb-on-brand) 14%,transparent);--gb-bg:var(--gb-brand);--gb-ok:var(--gb-on-brand);--gb-warn:var(--gb-on-brand);--gb-bad:var(--gb-on-brand);--gb-info:var(--gb-on-brand)}
.gb-bg-brand{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-bg-brand .gb-lead,.gb-bg-brand .gb-meta,.gb-bg-brand p{color:inherit}
.gb-bg-gradient{background:linear-gradient(135deg,var(--gb-brand),color-mix(in srgb,var(--gb-brand) 78%,var(--gb-on-brand)));color:var(--gb-on-brand)}.gb-bg-gradient .gb-lead,.gb-bg-gradient p{color:inherit}
.gb-btn{display:inline-block;padding:${BTN[b.size]};font-weight:${b.weight};${b.uppercase ? "text-transform:uppercase;letter-spacing:.04em;" : ""}background:var(--gb-brand);color:var(--gb-on-brand);border:2px solid var(--gb-brand);border-radius:var(--gb-radius);text-decoration:none;cursor:pointer;transition:transform .15s,box-shadow .15s,filter .15s}
.gb-btn:hover{filter:brightness(1.08)}.gb-btn:focus-visible{outline:3px solid var(--gb-text);outline-offset:2px}${hover}
.gb-btn-ghost{background:transparent;color:var(--gb-link)}${btnExtra}.gb-btn-row{display:flex;flex-wrap:wrap;gap:.75rem}
.gb-bg-brand .gb-btn,.gb-bg-gradient .gb-btn{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}
@media(max-width:720px){.gb-hide-phone{display:none!important}}
.gb-minh-small{min-height:240px}.gb-minh-medium{min-height:420px}.gb-minh-large{min-height:620px}.gb-minh-full{min-height:100vh;min-height:100svh}
.gb-section[class*="gb-minh-"]{display:flex;flex-direction:column}.gb-section[class*="gb-minh-"]>.gb-inner{width:100%}.gb-va-middle{justify-content:center}.gb-va-bottom{justify-content:flex-end}
@media(max-width:720px){.gb-pt-small{--gb-ts:.85;font-size:.92rem}.gb-pt-large{--gb-ts:1.15;font-size:1.08rem}}@media(min-width:721px){.gb-hide-desktop{display:none!important}}
.gb-js .gb-reveal-fade:not(.gb-in),.gb-js .gb-reveal-up:not(.gb-in){opacity:0}.gb-js .gb-reveal-up:not(.gb-in){transform:translateY(24px)}.gb-reveal-fade,.gb-reveal-up{transition:opacity .6s ease,transform .6s ease}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}.gb-js .gb-reveal-fade:not(.gb-in),.gb-js .gb-reveal-up:not(.gb-in){opacity:1;transform:none}}
${d.consent.enabled ? CONSENT_CSS : ""}
${safeCss(d.customCss)}`;
}
