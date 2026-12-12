import { LEGACY_TYPES } from "./model.ts";
import { DESCRIPTIONS } from "./sections/descriptions.ts";
import type { SectionDef } from "./sections/types.ts";
import { header, footer } from "./sections/chrome.ts";
import { hero, features, pricing, faq, cta } from "./sections/marketing.ts";
import { testimonials, stats, logos, steps, newsletter, gallery } from "./sections/social.ts";
import { split, team, timeline, video, comparison, text, spacer, banner } from "./sections/more.ts";
import { form, contact, waitlist } from "./sections/forms.ts";
import { postSidebar } from "./sections/postlayout.ts";
import { EXTRA_SECTIONS } from "./sections/extra.ts";
import { EXTRA2_SECTIONS } from "./sections/extra2.ts";
import { BOOKING_SECTIONS } from "./sections/bookings.ts";
import { EVENT_SECTIONS } from "./sections/events.ts";
import { COMMUNITY_SECTIONS } from "./sections/community.ts";
import { INFO_SECTIONS } from "./sections/info.ts";
import { EXTRA3_SECTIONS } from "./sections/extra3.ts";
import { COMMERCE_SECTIONS } from "./sections/commerce.ts";
import { PORTFOLIO_SECTIONS } from "./sections/portfolio.ts";
import { DOCS_SECTIONS } from "./sections/docs.ts";
import { MORE2_SECTIONS } from "./sections/more2.ts";
import { INTERACTIVE_SECTIONS } from "./sections/interactive.ts";
import { POST_EXTRA_SECTIONS } from "./sections/postextras.ts";
import { BLOG_EXTRA_SECTIONS } from "./sections/blogextras.ts";
import { MORE_EXTRA_SECTIONS } from "./sections/moreextras.ts";
import { MORE_EXTRA2_SECTIONS } from "./sections/moreextras2.ts";
import { WILD_SECTIONS } from "./sections/wild.ts";
import { POST_ASIDE_SECTIONS } from "./sections/postaside.ts";
import { EVENT_FEED_SECTIONS } from "./sections/eventfeeds.ts";
import { MEDIA_SECTIONS } from "./sections/media.ts";
import { HOME_FX_SECTIONS } from "./sections/homefx.ts";
import { TOOLS_SECTIONS } from "./sections/tools.ts";
import { TOOLS2_SECTIONS } from "./sections/tools2.ts";
import { postFeed, postHeader, postContent, archiveHeader, notFound } from "./sections/blog.ts";

/** The section registry: adding a section = adding a definition here. */
const ALL: SectionDef<any>[] = [header, footer, hero, features, pricing, faq, cta, testimonials, stats, logos, steps, newsletter, gallery, split, team, timeline, video, comparison, text, spacer, banner, form, contact, waitlist, postFeed, postHeader, postContent, postSidebar, archiveHeader, notFound, ...EXTRA_SECTIONS, ...EXTRA2_SECTIONS, ...EVENT_SECTIONS, ...COMMUNITY_SECTIONS, ...INFO_SECTIONS, ...EXTRA3_SECTIONS, ...COMMERCE_SECTIONS, ...PORTFOLIO_SECTIONS, ...DOCS_SECTIONS, ...MORE2_SECTIONS, ...INTERACTIVE_SECTIONS, ...POST_EXTRA_SECTIONS, ...BLOG_EXTRA_SECTIONS, ...MORE_EXTRA_SECTIONS, ...MORE_EXTRA2_SECTIONS, ...HOME_FX_SECTIONS, ...WILD_SECTIONS, ...POST_ASIDE_SECTIONS, ...EVENT_FEED_SECTIONS, ...MEDIA_SECTIONS, ...TOOLS_SECTIONS, ...TOOLS2_SECTIONS, ...BOOKING_SECTIONS];
for (const d of ALL) d.description = DESCRIPTIONS[d.type];
export const registry = new Map<string, SectionDef<any>>(ALL.map((d) => [d.type, d]));
export function getDef(type: string): SectionDef<any> {
  const d = registry.get(LEGACY_TYPES[type] ?? type);
  if (!d) throw new Error(`Unknown section type "${type}"`);
  return d;
}
export const defaultsFor = (type: string): Record<string, unknown> => getDef(type).schema.parse({});
