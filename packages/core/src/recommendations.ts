import type { Theme } from "./model.ts";

/** One of the site's Ghost recommendations (Ghost Admin → Settings → Growth → Recommendations). */
export interface GhostRecommendation { title: string; url: string; excerpt: string; image: string }
/** Section types with a reading list that can come from the Ghost site's recommendations. */
const TYPES = new Set(["feed-picks-aside", "feed-tabs-aside"]);
const allSections = (t: Theme) => [t.header, t.footer, ...Object.values(t.pages).flat()] as { type: string; settings: Record<string, any> }[];
const sourceOf = (s: { settings: Record<string, any> }): string => String(s.settings.picksSource ?? "ghost");

/** Whether any section would use the linked site's recommendations (so the server knows to fetch them). */
export function usesRecommendations(theme: Theme): boolean { return allSections(theme).some((s) => TYPES.has(s.type) && sourceOf(s) !== "manual"); }

const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** A copy of the theme whose reading lists include the site's Ghost recommendations. `recs` undefined = unavailable, so the lists you typed stay as they are. */
export function applyRecommendations(theme: Theme, recs: GhostRecommendation[] | undefined): Theme {
  if (!recs) return theme;
  const t = structuredClone(theme) as Theme;
  for (const s of allSections(t)) {
    if (!TYPES.has(s.type)) continue; const mode = sourceOf(s); if (mode === "manual") continue;
    const kind = String(s.settings.recLabel ?? "Recommended").slice(0, 30);
    const mapped = recs.filter((r) => /^https?:\/\//i.test(r.url) && r.title).map((r) => ({ kind, title: r.title.slice(0, 200), by: host(r.url).slice(0, 80), note: r.excerpt.replace(/\s+/g, " ").trim().slice(0, 200), url: r.url }));
    if (mode === "ghost") { if (mapped.length) s.settings.picks = mapped.slice(0, 40); continue; }
    const have = new Set((s.settings.picks ?? []).map((p: any) => p.url).filter(Boolean));
    s.settings.picks = [...(s.settings.picks ?? []), ...mapped.filter((m) => !have.has(m.url))].slice(0, 40);
  }
  return t;
}
