import type { RenderCtx } from "./types.ts";
import { esc } from "../util.ts";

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
