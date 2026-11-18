import type { Theme } from "./model.ts";

/** Section types with a reading list that can show the site's Ghost recommendations (Ghost's `{{recommendations}}` theme helper). */
const TYPES = new Set(["feed-picks-aside", "feed-tabs-aside"]);
const allSections = (t: Theme) => [t.header, t.footer, ...Object.values(t.pages).flat()] as { type: string; settings: Record<string, any> }[];

/** Whether any section asks for Ghost's recommendations, so the theme ships the partial that styles them. */
export function usesRecommendations(theme: Theme): boolean { return allSections(theme).some((s) => TYPES.has(s.type) && String(s.settings.picksSource ?? "ghost") !== "manual"); }
