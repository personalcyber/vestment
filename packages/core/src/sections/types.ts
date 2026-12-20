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
  /** The credit text stored with a library image (empty if none, or if credits are switched off). */
  credit(ref: unknown): string;
  /** Preview mode adds data-gb-* attributes for click-in-place editing. */
  preview: boolean;
  /** Base URL of the editor's public form endpoint ("" in preview = same origin). Undefined when not configured. */
  formEndpoint?: string;
  /** The site-wide CAPTCHA setup: the default provider and the public site keys of the third-party providers (secrets never reach the theme). */
  captcha?: CaptchaBuild;
  /** Where the site's RSS feed lives: /rss/ by default, /blog/rss/ once the generated routes move the posts collection. */
  feedPath?: string;
  /** The page type currently being rendered (header/footer render with "home"). */
  page: "home" | "posts" | "post" | "page" | "tag" | "author" | "error";
}

export interface CaptchaBuild { default: string; sites: Record<string, string> }

export interface SectionDef<T extends z.ZodTypeAny = z.ZodTypeAny> {
  type: string;
  label: string;
  category: "Header" | "Footer" | "Hero" | "Features" | "Pricing" | "Content" | "Conversion" | "Blog" | "Post" | "Error" | "Events" | "Community" | "Info" | "Commerce" | "Portfolio" | "Docs" | "Media";
  /** Page types this section may be placed on ("*" = any). */
  pages: ("*" | "home" | "posts" | "post" | "page" | "tag" | "author" | "error")[];
  /** Global sections (header/footer) are not placed in page lists. */
  global?: boolean;
  /** Needs the editor's public endpoint at runtime (forms, waitlists). */
  needsEndpoint?: boolean;
  /** One plain-language line shown on hover in Browse sections (see descriptions.ts). */
  description?: string;
  schema: T;
  render(s: z.infer<T>, ctx: RenderCtx, id?: string): string;
  css?: string;
  /** CSS needed only when these settings use it (a widget that borrows another section's styles). Added to the page's CSS after `css`. */
  cssFor?(s: z.infer<T>): string;
}

/** Colour, gradient, image and video background controls (shared by every section and the footer). */
export const BgFields = {
  /** Custom gradient: two colours and an angle. */
  bgFrom: z.string().regex(/^#[0-9a-fA-F]{6}$/, "A colour like #4f46e5").default("#4f46e5"),
  bgTo: z.string().regex(/^#[0-9a-fA-F]{6}$/, "A colour like #9333ea").default("#9333ea"),
  bgAngle: z.number().int().min(0).max(360).default(135),
  /** Image or video behind the section. The video is a direct link to an .mp4 / .webm file (for example one uploaded to Ghost); it plays muted and looped. */
  bgImage: z.string().default(""),
  bgVideo: z.string().regex(/^$|^(https?:\/\/|\/)[^\s"'<>]+\.(mp4|webm|ogv|m4v)(\?[^\s"'<>]*)?$/i, "A link to an .mp4, .webm or .ogv file").default("").describe("Link to an .mp4 / .webm file. Plays muted and looped, and stays still for visitors who prefer reduced motion."),
  bgPoster: z.string().default("").describe("Picture shown before the video loads, and instead of it when motion is reduced."),
  bgOverlay: z.number().int().min(0).max(90).default(60).describe("Darkening over the picture or video, in percent, so the text stays readable."),
  /** Ken Burns effect: 1 to 8 photos that pan, zoom and cross-fade behind the section. */
  bgImages: z.array(z.object({ image: z.string().default("") })).max(8).default([]).describe("The photos for the Ken Burns effect, up to 8, shown in this order. Wide photos at least 1600 px across work best."),
  bgKbDuration: z.number().min(4).max(20).default(8).describe("Seconds each photo stays on screen."),
  bgKbFade: z.enum(["quick", "smooth", "slow"]).default("smooth").describe("How long one photo takes to dissolve into the next, as a share of the time it is shown: quick 15%, smooth 25%, slow 40%."),
  bgKbMotion: z.enum(["mixed", "zoom-in", "zoom-out", "pan"]).default("mixed").describe("How the photos move: slowly zoom in, zoom out, drift sideways, or a mix that changes from photo to photo."),
  bgPosition: z.enum(["center", "top", "bottom", "left", "right"]).default("center").describe("Which part of the picture stays in view when it is cropped."),
};

/** Style settings every page section shares (FR-DS-07/08). */
export const Common = z.object({
  width: z.enum(["narrow", "normal", "wide", "full"]).default("normal"),
  frame: z.enum(["full", "contained", "paper"]).default("full").describe("full: the section (and its background) reaches the screen edges. contained: a rounded panel inside the page width, with the page showing around it. paper: a raised sheet with a soft shadow, in the Surface colour, that images may overlap."),
  overlap: z.enum(["none", "small", "medium", "large"]).default("none").describe("Pull this section up over the one above it, so a panel or cards overlap the end of a hero. Works best with the paper or contained frame."),
  background: z.enum(["none", "surface", "brand", "gradient", "gradient-custom", "image", "video", "kenburns", "cover", "glow", "dots", "grid", "glass"]).default("none")
    .describe("none: no background of its own, so a background picture set on the page shows through as it scrolls. glass: a see-through, blurred panel that keeps text readable over a page picture. gradient: from your brand colour. gradient-custom: your own two colours and angle. image / video: a picture or looping video behind the section, darkened by Overlay. kenburns: several photos that slowly pan, zoom and fade into each other behind the section, darkened by Overlay (set them in Photos; with none the section stays plain). cover: the publication cover image set in Ghost (Settings \u2192 Design), darkened by Overlay; a site without one shows a plain section."),
  ...BgFields,
  /** Space above and below, in em: 1 is the Design \u2192 Spacing value (5rem on Normal), 0.5 half of it, 2 double. */
  spaceAbove: z.number().min(0).max(6).default(1).describe("Space above this section, in em: 1 is the Design \u2192 Spacing size (80px on Normal), 0.5 half, 2 double."),
  spaceBelow: z.number().min(0).max(6).default(1).describe("Space below this section, in em: 1 is the Design \u2192 Spacing size (80px on Normal), 0.5 half, 2 double."),
  anchor: z.string().regex(/^[a-z0-9-]*$/).default(""),
  /** Sizing (FR-DS-08): minimum height, and where the content sits inside it. */
  minHeight: z.enum(["auto", "small", "medium", "large", "full"]).default("auto"),
  valign: z.enum(["top", "middle", "bottom"]).default("top"),
  /** Phone-only (FR-DS-10): spacing and text size that apply on small screens only. */
  phoneSpaceAbove: z.number().min(0).max(4).optional().describe("Space above on phones, in em. Blank is the same as on larger screens."),
  phoneSpaceBelow: z.number().min(0).max(4).optional().describe("Space below on phones, in em. Blank is the same as on larger screens."),
  phoneText: z.enum(["small", "normal", "large"]).default("normal"),
  /** Motion: reveal when scrolled into view (respects prefers-reduced-motion). */
  reveal: z.enum(["none", "fade", "up"]).default("none"),
  /** Advanced: hide this section on phones or on larger screens. */
  hideOn: z.enum(["none", "phone", "desktop"]).default("none"),
});
/** Heroes used to carry Frame on their own; every section has it now (see Common). */
export const HeroCommon = Common;


