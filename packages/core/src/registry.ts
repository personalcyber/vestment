import type { SectionDef } from "./sections/types.ts";
import { header, footer } from "./sections/chrome.ts";
import { hero, features, pricing, faq, cta } from "./sections/marketing.ts";
import { testimonials, stats, logos, steps, newsletter, gallery } from "./sections/social.ts";
import { split, team, timeline, video, comparison, text, spacer, banner } from "./sections/more.ts";
import { form, contact, waitlist } from "./sections/forms.ts";
import { postSidebar } from "./sections/postlayout.ts";
import { EXTRA_SECTIONS } from "./sections/extra.ts";
import { EXTRA2_SECTIONS } from "./sections/extra2.ts";
import { postFeed, postHeader, postContent, archiveHeader, notFound } from "./sections/blog.ts";

/** The section registry: adding a section = adding a definition here. */
const ALL: SectionDef<any>[] = [header, footer, hero, features, pricing, faq, cta, testimonials, stats, logos, steps, newsletter, gallery, split, team, timeline, video, comparison, text, spacer, banner, form, contact, waitlist, postFeed, postHeader, postContent, postSidebar, archiveHeader, notFound, ...EXTRA_SECTIONS, ...EXTRA2_SECTIONS];
export const registry = new Map<string, SectionDef<any>>(ALL.map((d) => [d.type, d]));
export function getDef(type: string): SectionDef<any> {
  const d = registry.get(type);
  if (!d) throw new Error(`Unknown section type "${type}"`);
  return d;
}
export const defaultsFor = (type: string): Record<string, unknown> => getDef(type).schema.parse({});
