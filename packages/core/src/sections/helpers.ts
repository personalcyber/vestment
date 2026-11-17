import type { RenderCtx } from "./types.ts";
import { z } from "zod";
import { esc, url } from "../util.ts";
import { ICONS } from "../icons.ts";

export function wrap(type: string, c: any, ctx: RenderCtx, inner: string, id?: string): string {
  const style: string[] = [];
  if (c.paddingTop !== undefined) style.push(`--gb-pt:${c.paddingTop}px`);
  if (c.paddingBottom !== undefined) style.push(`--gb-pb:${c.paddingBottom}px`);
  if (c.phonePaddingTop !== undefined) style.push(`--gb-ppt:${c.phonePaddingTop}px`);
  if (c.phonePaddingBottom !== undefined) style.push(`--gb-ppb:${c.phonePaddingBottom}px`);
  const attrs = [
    `class="gb-section gb-s-${type} gb-w-${c.width ?? "normal"} gb-bg-${c.background ?? "none"}${c.reveal && c.reveal !== "none" ? ` gb-reveal-${c.reveal}` : ""}${c.hideOn && c.hideOn !== "none" ? ` gb-hide-${c.hideOn}` : ""}${c.minHeight && c.minHeight !== "auto" ? ` gb-minh-${c.minHeight}` : ""}${c.valign && c.valign !== "top" ? ` gb-va-${c.valign}` : ""}${c.phoneText && c.phoneText !== "normal" ? ` gb-pt-${c.phoneText}` : ""}"`,
    c.anchor ? `id="${esc(c.anchor)}"` : "",
    style.length ? `style="${style.join(";")}"` : "",
    ctx.preview && id ? `data-gb-id="${esc(id)}" data-gb-type="${type}"` : "",
  ].filter(Boolean).join(" ");
  return `<section ${attrs}><div class="gb-inner">${inner}</div></section>`;
}
export const heading = (level: number, cls: string, text: string) => `<h${level} class="${cls}">${esc(text)}</h${level}>`;

/** Preview-only marker that makes a text setting editable in place (FR-ED-01). */
export const F = (ctx: RenderCtx, key: string) => (ctx.preview ? ` data-gb-f="${key}"` : "");

/** Per-button icon settings: pick an icon name (or none) and where it sits. */
export const IconField = z.enum(["", ...Object.keys(ICONS)] as [string, ...string[]]).default("");
export const IconPosField = z.enum(["before", "after", "only"]).default("before");
/** Icons that point somewhere; mirrored in right-to-left themes. */
const DIRECTIONAL = new Set(["arrow-right", "arrow-left", "chevron-right", "chevron-left", "arrow-up-right", "external-link", "log-in", "send"]);
export const iconSvg = (name: string) => (ICONS[name] ? `<svg class="gb-ico${DIRECTIONAL.has(name) ? " gb-ico-dir" : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>` : "");
/** The class additions and inner markup for a button with an optional icon (shared by links, <button>s and form submits). */
export function btnParts(label: string, icon?: string, pos?: string): { cls: string; inner: string } {
  const ic = icon ? iconSvg(icon) : ""; const only = !!ic && pos === "only";
  const text = only ? `<span class="gb-sr">${esc(label)}</span>` : esc(label);
  return { cls: `${ic ? " gb-has-ico" : ""}${only ? " gb-btn-only" : ""}`, inner: !ic ? text : pos === "after" ? `${text}${ic}` : `${ic}${text}` };
}
/** One button link, with an optional icon before/after the label or on its own (the label then becomes the accessible name). `rawHref` is an already-escaped href. */
export function button(o: { label: string; url: string; ghost?: boolean; icon?: string; pos?: string; extra?: string; rawHref?: string }): string {
  const p = btnParts(o.label, o.icon, o.pos);
  return `<a class="gb-btn${o.ghost ? " gb-btn-ghost" : ""}${p.cls}" href="${o.rawHref ?? url(o.url)}"${o.extra ? ` ${o.extra}` : ""}>${p.inner}</a>`;
}
