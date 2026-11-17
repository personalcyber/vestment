import type { Theme } from "./model.ts";
import { googleIcsUrl, type FeedEvent } from "./ics.ts";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const TYPES = new Set(["calendar-month", "event-list"]);

/** Every Google Calendar a theme's sections point at (distinct, with the URL we would fetch). */
export function calendarSources(theme: Theme): { source: string; url: string | null }[] {
  const seen = new Map<string, string | null>();
  for (const s of allSections(theme)) { const g = String((s.settings as any).googleCalendar ?? "").trim(); if (TYPES.has(s.type) && g) seen.set(g, googleIcsUrl(g)); }
  return [...seen].map(([source, url]) => ({ source, url }));
}
const allSections = (t: Theme) => [t.header, t.footer, ...Object.values(t.pages).flat()] as { type: string; settings: Record<string, any> }[];

/** The date window a section needs from its feed. */
export function windowFor(type: string, settings: Record<string, any>, today: Date): { from: string; to: string } {
  if (type === "calendar-month") {
    const total = settings.followToday !== false && (settings.months ?? 4) > 1 ? 12 : (settings.months ?? 4);
    const y = settings.year ?? 2027, m = settings.month ?? 3;
    return { from: `${y}-${pad(m)}-01`, to: ymd(new Date(Date.UTC(y, m - 1 + total, 0))) };
  }
  return { from: ymd(new Date(today.getTime() - 86400000)), to: ymd(new Date(today.getTime() + 366 * 86400000)) };
}

/** A copy of the theme with each section's Google Calendar events merged into its own. `events(source, from, to)` supplies them (undefined = unavailable, leave the section alone). */
export function applyCalendars(theme: Theme, events: (source: string, from: string, to: string) => FeedEvent[] | undefined, today = new Date()): Theme {
  const t = structuredClone(theme) as Theme;
  for (const s of allSections(t)) {
    const g = String(s.settings.googleCalendar ?? "").trim();
    if (!TYPES.has(s.type) || !g) continue;
    const { from, to } = windowFor(s.type, s.settings, today);
    const feed = events(g, from, to); if (!feed) continue;
    if (s.type === "calendar-month") {
      const lines: string[] = [];
      for (const e of feed) { const span = Math.min(30, Math.round((Date.parse(`${e.endDate}T00:00:00Z`) - Date.parse(`${e.date}T00:00:00Z`)) / 86400000)); for (let i = 0; i <= span; i++) lines.push(`${ymd(new Date(Date.parse(`${e.date}T00:00:00Z`) + i * 86400000))} | ${e.title.replace(/\|/g, "/")}${e.url ? ` | ${e.url}` : ""}`); }
      s.settings.events = [...(s.settings.events ?? []), ...lines].slice(0, 400);
    } else {
      const items = feed.slice(0, Math.max(1, Math.min(100, Number(s.settings.googleLimit) || 10))).map((e) => ({ date: e.date, time: e.time, title: e.title.slice(0, 200), place: e.place.slice(0, 120), url: /^https?:\/\//i.test(e.url) ? e.url : "", tag: "" }));
      s.settings.items = [...(s.settings.items ?? []), ...items].slice(0, 400);
    }
  }
  return t;
}
