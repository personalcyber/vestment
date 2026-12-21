import { HOLIDAY_SOURCE, calendarSources, googleIcsUrl, parseIcs, type FeedEvent, type Theme } from "@ghost-editor/core";

export type IcsFetcher = (url: string) => Promise<string>;
const TTL = 15 * 60_000, MAX_BYTES = 3_000_000;

/** Default fetcher: only ever called with a calendar.google.com iCal URL (see googleIcsUrl). */
export const fetchIcsText: IcsFetcher = async (url) => {
  const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000), headers: { Accept: "text/calendar" } });
  if (r.status === 404 || r.status === 403) throw new Error("Google says this calendar is not public (or the ID is wrong). In Google Calendar, share it as 'Make available to public', or use its secret iCal address");
  if (!r.ok) throw new Error(`Google answered ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) throw new Error("The calendar feed is too large");
  const text = new TextDecoder().decode(buf);
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("That address did not return a calendar");
  return text;
};

/** How a calendar is named in a warning. */
const label = (source: string) => (source === HOLIDAY_SOURCE ? "The US holidays calendar" : `Google Calendar “${source.slice(0, 60)}”`);

export function createCalendarFeed(fetcher: IcsFetcher = fetchIcsText) {
  const cache = new Map<string, { at: number; text?: string; error?: string }>();
  /** Fetch (or refresh) every calendar the theme uses. Returns plain-words warnings for the ones that could not be read. */
  async function warm(doc: Theme, force = false): Promise<string[]> {
    const warnings: string[] = [];
    await Promise.all(calendarSources(doc).map(async ({ source, url }) => {
      if (!url) { warnings.push(`${label(source)} is not a calendar ID or a calendar.google.com iCal link.`); return; }
      const c = cache.get(url);
      if (!force && c && Date.now() - c.at < TTL && c.text) return;
      try { cache.set(url, { at: Date.now(), text: await fetcher(url) }); }
      catch (e) { const msg = (e as Error).message; if (c?.text) { cache.set(url, { ...c, at: Date.now() - TTL + 60_000 }); warnings.push(`${label(source)} could not be refreshed (${msg}); using the last copy.`); } else { cache.set(url, { at: Date.now(), error: msg }); warnings.push(`${label(source)}: ${msg}.`); } }
    }));
    return warnings;
  }
  /** Synchronous lookup used while building; undefined when the calendar has not been fetched. */
  function events(source: string, from: string, to: string): FeedEvent[] | undefined {
    const url = googleIcsUrl(source); const c = url ? cache.get(url) : undefined;
    return c?.text ? parseIcs(c.text, from, to) : undefined;
  }
  return { warm, events };
}
