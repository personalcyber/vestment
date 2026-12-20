import type { RenderCtx } from "./types.ts";
import { z } from "zod";
import { esc, url, KB_FADE } from "../util.ts";
import { ICONS } from "../icons.ts";
import { BRAND_ICONS } from "../brandIcons.ts";
import { ratio } from "../contrast.ts";

const hexMix = (a: string, b: string) => "#" + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("");
/** Text colour for a gradient: whichever of white/black reads better on the middle of it (the text sits mostly there). */
const onGradient = (a: string, b: string) => { const m = hexMix(a, b); return ratio("#ffffff", m) >= ratio("#000000", m) ? "#ffffff" : "#000000"; };
const POS: Record<string, string> = { center: "center", top: "center top", bottom: "center bottom", left: "left center", right: "right center" };
/** What a background setting needs: the class kind, an optional media layer, and inline CSS variables. */
export function bgParts(c: any, ctx: RenderCtx): { kind: string; media: string; style: string[] } {
  const style: string[] = [];
  // Background: a picture or video needs a source, otherwise the section falls back to a plain one.
  let bgKind: string = c.background ?? "none"; let media = "";
  if (bgKind === "image" || bgKind === "video") {
    const poster = c.bgPoster || (bgKind === "image" ? c.bgImage : "");
    const dm = poster ? ctx.dims(poster) : undefined;
    const pic = poster ? `<img class="gb-bgm-img" src="${ctx.img(poster)}" alt="" width="${dm?.w ?? 1600}" height="${dm?.h ?? 900}" loading="lazy" decoding="async">` : "";
    if (bgKind === "video" && c.bgVideo) media = `${pic}<video class="gb-bgm-vid" src="${esc(c.bgVideo)}" autoplay muted loop playsinline preload="metadata" aria-hidden="true" tabindex="-1" disablepictureinpicture></video>`;
    else if (pic) media = pic;
    else bgKind = "none";
    if (media) media = `<div class="gb-bgm" aria-hidden="true">${media}<div class="gb-bgm-shade"></div></div>`;
    if (media) { style.push(`--gb-ov:${(c.bgOverlay ?? 45) / 100}`, `--gb-op:${POS[c.bgPosition ?? "center"] ?? "center"}`, "--gb-brand:#111111", "--gb-on-brand:#ffffff"); }
  } else if (bgKind === "kenburns") {
    const photos = (c.bgImages ?? []).map((x: any) => String(x?.image ?? "").trim()).filter(Boolean).slice(0, 8);
    if (!photos.length) bgKind = "none";
    else {
      const n = photos.length, d = c.bgKbDuration ?? 8, fk = c.bgKbFade ?? "smooth", fd = KB_FADE[fk] ?? KB_FADE.smooth;
      // Each photo shows for d seconds plus its fade, so a photo's slice of the slow movement is d(1+fade) of the n·d loop.
      const k = n === 1 ? 1 : n / (1 + fd), dz = 0.15, r = (v: number) => Math.round(v * 1000) / 1000;
      const layers = photos.map((p: string, i: number) => {
        const m = c.bgKbMotion === "mixed" || !c.bgKbMotion ? (["zoom-in", "pan", "zoom-out", "pan"] as const)[i % 4] : c.bgKbMotion;
        const flip = m === "pan" && i % 4 === 3 ? -1 : 1;
        const v = m === "zoom-in" ? [1, 1 + dz * k, 0, 0] : m === "zoom-out" ? [1 + dz, 1 + dz - dz * k, 0, 0] : [1.12, 1.12, -4 * flip, (-4 + 8 * k) * flip];
        const dm = ctx.dims(p);
        return `<div class="gb-kb-l" style="--kd:${r(i * d - n * d)}s;--s0:${r(v[0])};--s1:${r(v[1])};--x0:${r(v[2])};--x1:${r(v[3])}"><img class="gb-bgm-img" src="${ctx.img(p)}" alt="" width="${dm?.w ?? 1600}" height="${dm?.h ?? 900}"${i ? ` loading="lazy"` : ` fetchpriority="high"`} decoding="async"></div>`;
      }).join("");
      media = `<div class="gb-bgm gb-kb gb-kb-n${n} gb-kb-f-${fk}" style="--gb-kbd:${d}s;--gb-kbt:${r(n * d)}s" aria-hidden="true">${layers}<div class="gb-bgm-shade"></div></div>`;
      style.push(`--gb-ov:${(c.bgOverlay ?? 45) / 100}`, `--gb-op:${POS[c.bgPosition ?? "center"] ?? "center"}`, "--gb-brand:#111111", "--gb-on-brand:#ffffff");
      bgKind = "image";
    }
  } else if (bgKind === "cover") {
    // The publication cover image from Ghost's own settings, read when the page is served, so changing it in Ghost changes the section. No cover image: a plain section.
    const has = "{{#if @site.cover_image}}", end = "{{/if}}";
    media = `${has}<div class="gb-bgm" aria-hidden="true"><img class="gb-bgm-img" src="{{@site.cover_image}}" alt="" width="1600" height="900" loading="lazy" decoding="async"><div class="gb-bgm-shade"></div></div>${end}`;
    style.push(`${has}--gb-ov:${(c.bgOverlay ?? 45) / 100};--gb-op:${POS[c.bgPosition ?? "center"] ?? "center"};--gb-brand:#111111;--gb-on-brand:#ffffff${end}`);
    bgKind = `${has}image{{else}}none${end}`;
  } else if (bgKind === "gradient-custom") {
    const a = c.bgFrom ?? "#4f46e5", b = c.bgTo ?? "#9333ea";
    style.push(`--gb-g1:${a}`, `--gb-g2:${b}`, `--gb-gdeg:${c.bgAngle ?? 135}deg`, `--gb-brand:${hexMix(a, b)}`, `--gb-on-brand:${onGradient(a, b)}`);
  }
  return { kind: bgKind, media, style };
}

export function wrap(type: string, c: any, ctx: RenderCtx, inner: string, id?: string): string {
  const { kind: bgKind, media, style } = bgParts(c, ctx);
  if (c.spaceAbove !== undefined && c.spaceAbove !== 1) style.push(`--gb-pt:${c.spaceAbove}`);
  if (c.spaceBelow !== undefined && c.spaceBelow !== 1) style.push(`--gb-pb:${c.spaceBelow}`);
  if (c.phoneSpaceAbove !== undefined) style.push(`--gb-ppt:${c.phoneSpaceAbove}`);
  if (c.phoneSpaceBelow !== undefined) style.push(`--gb-ppb:${c.phoneSpaceBelow}`);
  const attrs = [
    `class="gb-section gb-s-${type} gb-w-${c.width ?? "normal"}${c.frame === "contained" ? " gb-fr-contained" : c.frame === "paper" ? " gb-fr-paper" : ""}${c.overlap && c.overlap !== "none" ? ` gb-ov-${c.overlap}` : ""} gb-bg-${bgKind}${media ? (bgKind.startsWith("{{#if") ? "{{#if @site.cover_image}} gb-has-bgm{{/if}}" : " gb-has-bgm") : ""}${c.reveal && c.reveal !== "none" ? ` gb-reveal-${c.reveal}` : ""}${c.hideOn && c.hideOn !== "none" ? ` gb-hide-${c.hideOn}` : ""}${c.minHeight && c.minHeight !== "auto" ? ` gb-minh-${c.minHeight}` : ""}${c.valign && c.valign !== "top" ? ` gb-va-${c.valign}` : ""}${c.phoneText && c.phoneText !== "normal" ? ` gb-pt-${c.phoneText}` : ""}"`,
    c.anchor ? `id="${esc(c.anchor)}"` : "",
    style.length ? `style="${style.join(";")}"` : "",
    ctx.preview && id ? `data-gb-id="${esc(id)}" data-gb-type="${type}"` : "",
  ].filter(Boolean).join(" ");
  return `<section ${attrs}>${media}<div class="gb-inner">${inner}</div></section>`;
}
export const heading = (level: number, cls: string, text: string) => `<h${level} class="${cls}">${esc(text)}</h${level}>`;

/** Preview-only marker that makes a text setting editable in place (FR-ED-01). */
export const F = (ctx: RenderCtx, key: string) => (ctx.preview ? ` data-gb-f="${key}"` : "");

/** Per-button icon settings: pick an icon name (or none) and where it sits. */
export const IconField = z.enum(["", ...Object.keys(ICONS)] as [string, ...string[]]).default("");
export const IconPosField = z.enum(["before", "after", "only"]).default("before");
/** Icons that point somewhere; mirrored in right-to-left themes. */
const DIRECTIONAL = new Set(["arrow-right", "arrow-left", "chevron-right", "chevron-left", "arrow-up-right", "external-link", "log-in", "send"]);
const BRAND_SVG = (name: string) => `<svg class="gb-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="${BRAND_ICONS[name]}"/></svg>`;
export const iconSvg = (name: string) => (BRAND_ICONS[name] ? BRAND_SVG(name) : ICONS[name] ? `<svg class="gb-ico${DIRECTIONAL.has(name) ? " gb-ico-dir" : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>` : "");
/** The class additions and inner markup for a button with an optional icon (shared by links, <button>s and form submits). */
export function btnParts(label: string, icon?: string, pos?: string): { cls: string; inner: string } {
  const ic = icon ? iconSvg(icon) : ""; const only = !!ic && pos === "only";
  const text = only ? `<span class="gb-sr">${esc(label)}</span>` : esc(label);
  return { cls: `${ic ? " gb-has-ico" : ""}${only ? " gb-btn-only" : ""}`, inner: !ic ? text : pos === "after" ? `${text}${ic}` : `${ic}${text}` };
}
/** One button link, with an optional icon before/after the label or on its own (the label then becomes the accessible name). `rawHref` is an already-escaped href. */
export function button(o: { label: string; url: string; ghost?: boolean; icon?: string; pos?: string; extra?: string; rawHref?: string; cls?: string }): string {
  const p = btnParts(o.label, o.icon, o.pos);
  return `<a class="gb-btn${o.ghost ? " gb-btn-ghost" : ""}${p.cls}${o.cls ? ` ${o.cls}` : ""}" href="${o.rawHref ?? url(o.url)}"${o.extra ? ` ${o.extra}` : ""}>${p.inner}</a>`;
}

/** Sign-up call to action: opens Ghost's own Portal sign-up, which asks for name and email and lets the visitor choose to join or subscribe (free or paid). Replaces the old email-only inline form. */
export function portalSignup(cls: string, label: string, icon?: string, pos?: string, extra = ""): string {
  return `<div class="gb-form gb-form-portal ${cls}">${button({ label, url: "#/portal/signup", icon, pos, extra: 'data-portal="signup"' + extra })}</div>`;
}

/** A third-party iframe. When the cookie banner is on, it carries no `src` (so nothing contacts the provider) until the visitor accepts cookies or presses Load content (FR-FORM-03). */
export function embedFrame(ctx: RenderCtx, o: { src: string; title: string; allow?: string; fullscreen?: boolean }): string {
  const common = `title="${esc(o.title)}" loading="lazy"${o.allow ? ` allow="${o.allow}"` : ""} referrerpolicy="strict-origin-when-cross-origin"${o.fullscreen ? " allowfullscreen" : ""}`;
  if (!ctx.design.consent.enabled) return `<iframe src="${esc(o.src)}" ${common}></iframe>`;
  return `<div class="gb-gate" data-gb-gate><iframe data-src="${esc(o.src)}" ${common}></iframe><div class="gb-gate-box"><p>${esc(ctx.t("This content comes from another site. It loads after you accept cookies, or when you choose."))}</p><button class="gb-btn" type="button" data-gb-gate-load>${esc(ctx.t("Load content"))}</button><noscript><a href="${esc(o.src)}" rel="noopener">${esc(o.title)}</a></noscript></div></div>`;
}
