import { z } from "zod";
import type { DesignSystem } from "../model.ts";

export interface RenderCtx {
  design: DesignSystem;
  /** Translate a visitor-facing string through the theme string table. */
  t(key: string): string;
  /** Resolve an image setting (URL or asset:<hash>.<ext>) to a Handlebars-safe expression/string. */
  img(ref: unknown): string;
  /** Real pixel size of an embedded image (undefined for external URLs), so width/height hold the space while it loads. */
  dims(ref: unknown): { w: number; h: number } | undefined;
  /** Preview mode adds data-gb-* attributes for click-in-place editing. */
  preview: boolean;
  /** Base URL of the editor's public form endpoint ("" in preview = same origin). Undefined when not configured. */
  formEndpoint?: string;
  /** The page type currently being rendered (header/footer render with "home"). */
  page: "home" | "posts" | "post" | "page" | "tag" | "author" | "error";
}

export interface SectionDef<T extends z.ZodTypeAny = z.ZodTypeAny> {
  type: string;
  label: string;
  category: "Header" | "Footer" | "Hero" | "Features" | "Pricing" | "Content" | "Conversion" | "Blog" | "Post" | "Error";
  /** Page types this section may be placed on ("*" = any). */
  pages: ("*" | "home" | "posts" | "post" | "page" | "tag" | "author" | "error")[];
  /** Global sections (header/footer) are not placed in page lists. */
  global?: boolean;
  /** Needs the editor's public endpoint at runtime (forms, waitlists). */
  needsEndpoint?: boolean;
  schema: T;
  render(s: z.infer<T>, ctx: RenderCtx, id?: string): string;
  css?: string;
}

/** Style settings every page section shares (FR-DS-07/08). */
export const Common = z.object({
  width: z.enum(["narrow", "normal", "wide", "full"]).default("normal"),
  background: z.enum(["none", "surface", "brand", "gradient"]).default("none"),
  paddingTop: z.number().min(0).max(400).optional(),
  paddingBottom: z.number().min(0).max(400).optional(),
  anchor: z.string().regex(/^[a-z0-9-]*$/).default(""),
  /** Motion: reveal when scrolled into view (respects prefers-reduced-motion). */
  reveal: z.enum(["none", "fade", "up"]).default("none"),
  /** Advanced: hide this section on phones or on larger screens. */
  hideOn: z.enum(["none", "phone", "desktop"]).default("none"),
});
