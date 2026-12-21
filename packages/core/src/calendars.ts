import type { Theme } from "./model.ts";
import { googleIcsUrl, type FeedEvent } from "./ics.ts";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
/** Section types that list events, and so can take them from a Google Calendar. */
const TYPES = new Set(["calendar-month", "event-list", "feed-events-aside", "feed-tabs-aside", "event-ticker", "event-up-next", "event-tickets"]);
/** Google's public US holidays calendar (federal holidays and observances). Fetched like any other public Google Calendar, only for sections that show holidays. */
export const HOLIDAY_SOURCE = "en.usa#holiday@group.v.calendar.google.com";
/** Whether a section shows the US holidays: its own choice, else the theme-wide switch (Design → Events calendar). Only the month calendar can show them. */
const holidaysOn = (theme: Theme, s: { type: string; settings: Record<string, any> }): boolean => s.type === "calendar-month" && (s.settings.holidays === "on" || ((s.settings.holidays ?? "theme") === "theme" && theme.design.calendar?.holidays === true));
/** The Google Calendar a section uses: its own if it has one, else the theme's (Design → Events calendar) unless the section opts out. */
const sourceFor = (theme: Theme, s: { type: string; settings: Record<string, any> }): string => {
  if (!TYPES.has(s.type)) return "";
  const own = String(s.settings.googleCalendar ?? "").trim(); if (own) return own;
  return s.settings.useSiteCalendar === false ? "" : String(theme.design.calendar?.google ?? "").trim();
};
/** A section's own calendar uses its own limit; the theme's calendar uses the limit set in Design. */
const limitFor = (theme: Theme, s: { settings: Record<string, any> }): number => Math.max(1, Math.min(100, (String(s.settings.googleCalendar ?? "").trim() ? Number(s.settings.googleLimit) : 0) || theme.design.calendar?.limit || 10));

/** Every Google Calendar a theme's sections point at (distinct, with the URL we would fetch). */
export function calendarSources(theme: Theme): { source: string; url: string | null }[] {
  const seen = new Map<string, string | null>();
  for (const s of allSections(theme)) { const g = sourceFor(theme, s); if (g) seen.set(g, googleIcsUrl(g)); if (holidaysOn(theme, s)) seen.set(HOLIDAY_SOURCE, googleIcsUrl(HOLIDAY_SOURCE)); }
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
    if (holidaysOn(t, s)) { // holidays go in their own list, never mixed with the section's events
      const { from, to } = windowFor(s.type, s.settings, today); const hol = events(HOLIDAY_SOURCE, from, to);
      if (hol) s.settings.holidayDates = hol.map((e) => `${e.date} | ${e.title.replace(/\|/g, "/").slice(0, 120)}`).slice(0, 400);
    }
    const g = sourceFor(t, s); if (!g) continue;
    const { from, to } = windowFor(s.type, s.settings, today);
    const feed = events(g, from, to); if (!feed) continue;
    if (s.type === "calendar-month") {
      const lines: string[] = [];
      for (const e of feed) { const span = Math.min(30, Math.round((Date.parse(`${e.endDate}T00:00:00Z`) - Date.parse(`${e.date}T00:00:00Z`)) / 86400000)); for (let i = 0; i <= span; i++) lines.push(`${ymd(new Date(Date.parse(`${e.date}T00:00:00Z`) + i * 86400000))} | ${e.title.replace(/\|/g, "/")}${e.url || e.addUrl ? ` | ${e.url}` : ""}${e.addUrl ? ` | ${e.addUrl}` : ""}`); }
      s.settings.events = [...(s.settings.events ?? []), ...lines].slice(0, 400);
    } else {
      const take = feed.slice(0, limitFor(t, s)); const have = new Set(((s.type === "event-list" ? s.settings.items : s.settings.events) ?? []).map((x: any) => `${x.date}|${x.title}`)); // an event already listed by hand is not added twice
      const fresh = take.filter((e) => !have.has(`${e.date}|${e.title.slice(0, 200)}`));
      if (s.type === "event-list") s.settings.items = [...(s.settings.items ?? []), ...fresh.map((e) => ({ date: e.date, time: e.time, title: e.title.slice(0, 200), place: e.place.slice(0, 120), url: /^https?:\/\//i.test(e.url) ? e.url : "", tag: "", addUrl: e.addUrl ?? "" }))].slice(0, 400);
      else s.settings.events = [...(s.settings.events ?? []), ...fresh.map((e) => ({ date: e.date, time: e.time, title: e.title.slice(0, 200), place: e.place.slice(0, 120), url: /^https?:\/\//i.test(e.url) ? e.url : "", addUrl: e.addUrl ?? "" }))].slice(0, 100);
    }
  }
  return t;
}
