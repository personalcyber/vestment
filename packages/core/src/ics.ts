/** A small iCalendar (.ics) reader: enough of RFC 5545 for a Google Calendar feed. Pure, no network. */
/** `addUrl` is a Google Calendar "add this event" link that carries the event's own date, time and place (not the whole calendar). */
export interface FeedEvent { date: string; endDate: string; time: string; title: string; place: string; url: string; addUrl?: string }

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const unesc = (v: string) => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
const WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

interface Prop { name: string; params: Record<string, string>; value: string }
function lines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) { if (/^[ \t]/.test(raw) && out.length) out[out.length - 1] += raw.slice(1); else if (raw) out.push(raw); }
  return out;
}
function prop(line: string): Prop | null {
  const i = (() => { let q = false; for (let k = 0; k < line.length; k++) { if (line[k] === '"') q = !q; else if (line[k] === ":" && !q) return k; } return -1; })();
  if (i < 0) return null;
  const [name, ...ps] = line.slice(0, i).split(";"); const params: Record<string, string> = {};
  for (const p of ps) { const [k, v = ""] = p.split("="); params[k.toUpperCase()] = v.replace(/"/g, ""); }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}
interface Stamp { date: Date; allDay: boolean; utc: boolean }
function stamp(p: Prop): Stamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const allDay = !m[4];
  return { date: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))), allDay, utc: !!m[7] };
}
function inZone(d: Date, tz: string): Date {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d);
    const g = (t: string) => +(f.find((x) => x.type === t)?.value ?? 0);
    return new Date(Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")));
  } catch { return d; }
}
const clock = (d: Date) => { const h = d.getUTCHours(), m = d.getUTCMinutes(); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`; };

interface Raw { uid: string; start: Stamp; end?: Stamp; title: string; place: string; url: string; rrule?: Record<string, string>; exdates: Set<string>; recId?: string; cancelled: boolean }

const stampDigits = (d: Date, allDay: boolean) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${allDay ? "" : `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`}`;
/** The link that offers one event to a visitor's own Google Calendar. `start` and `end` are wall-clock times held in UTC fields; an all-day event ends the day after its last day, as Google expects. `tz` is the calendar's time zone, when it has one. */
export function googleEventUrl(e: { title: string; place?: string; details?: string; start: Date; end: Date; allDay: boolean; tz?: string }): string {
  const q = (k: string, v: string | undefined) => (v ? `&${k}=${encodeURIComponent(v)}` : "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${stampDigits(e.start, e.allDay)}/${stampDigits(e.end, e.allDay)}${e.allDay ? "" : q("ctz", e.tz)}${q("location", e.place)}${q("details", e.details && /^https?:\/\//i.test(e.details) ? e.details : "")}`;
}

/** Events starting between `from` and `to` (YYYY-MM-DD, inclusive), oldest first, at most `max`. */
export function parseIcs(text: string, from: string, to: string, max = 400): FeedEvent[] {
  let calTz = ""; const raws: Raw[] = [];
  let cur: Prop[] | null = null;
  for (const line of lines(text)) {
    const p = prop(line); if (!p) continue;
    if (p.name === "X-WR-TIMEZONE") calTz = p.value.trim();
    if (p.name === "BEGIN" && p.value === "VEVENT") { cur = []; continue; }
    if (p.name === "END" && p.value === "VEVENT" && cur) {
      const get = (n: string) => cur!.find((x) => x.name === n);
      const ds = get("DTSTART"); const s = ds && stamp(ds);
      if (s) {
        const de = get("DTEND"); const rr = get("RRULE"); const rid = get("RECURRENCE-ID");
        const ex = new Set<string>(); for (const e of cur.filter((x) => x.name === "EXDATE")) for (const v of e.value.split(",")) { const st = stamp({ ...e, value: v }); if (st) ex.add(ymd(st.date)); }
        raws.push({ uid: get("UID")?.value ?? String(raws.length), start: s, end: de ? stamp(de) ?? undefined : undefined, title: unesc(get("SUMMARY")?.value ?? "") || "Event", place: unesc(get("LOCATION")?.value ?? "").split(",").slice(0, 2).join(",").trim(), url: (get("URL")?.value ?? "").trim(),
          rrule: rr ? Object.fromEntries(rr.value.split(";").map((kv) => kv.split("=") as [string, string])) : undefined, exdates: ex, recId: rid ? (stamp(rid) ? ymd(stamp(rid)!.date) : undefined) : undefined, cancelled: /CANCELLED/i.test(get("STATUS")?.value ?? "") });
      }
      cur = null; continue;
    }
    if (cur) cur.push(p);
  }
  const hi = new Date(`${to}T00:00:00Z`);
  const overridden = new Set(raws.filter((r) => r.recId).map((r) => `${r.uid}|${r.recId}`));
  const out: FeedEvent[] = [];
  const show = (r: Raw, startWall: Date, spanDays: number) => {
    let w = startWall;
    if (r.start.utc && calTz) w = inZone(startWall, calTz);
    const date = ymd(w);
    if (date < from || date > to) return;
    const allDay = r.start.allDay; const ms = r.end ? r.end.date.getTime() - r.start.date.getTime() : 0;
    const end = allDay ? addDays(w, Math.max(0, spanDays) + 1) : new Date(w.getTime() + (ms > 0 ? ms : 3600000));
    out.push({ date, endDate: ymd(addDays(w, Math.max(0, spanDays))), time: allDay ? "" : clock(w), title: r.title, place: r.place, url: r.url, addUrl: googleEventUrl({ title: r.title, place: r.place, details: r.url, start: w, end, allDay, tz: calTz }) });
  };
  for (const r of raws) {
    if (r.cancelled) continue;
    const span = r.end ? Math.max(0, Math.round((r.end.date.getTime() - r.start.date.getTime()) / 86400000) - (r.start.allDay ? 1 : 0)) : 0;
    if (r.recId) { show(r, r.start.date, span); continue; }
    if (!r.rrule) { show(r, r.start.date, span); continue; }
    const rule = r.rrule; const freq = rule.FREQ; const step = Math.max(1, +(rule.INTERVAL ?? 1) || 1);
    const count = rule.COUNT ? +rule.COUNT : Infinity;
    const until = rule.UNTIL ? stamp({ name: "UNTIL", params: {}, value: rule.UNTIL }) : null;
    const days = (rule.BYDAY ?? "").split(",").filter(Boolean);
    const t0 = r.start.date; const dayMs = 86400000; let n = 0;
    const emit = (d: Date): boolean => {
      if (until && d.getTime() > until.date.getTime() + (until.allDay ? dayMs - 1 : 0)) return false;
      if (d < t0) return true;
      if (++n > count) return false;
      if (d > addDays(hi, 1)) return false;
      const key = ymd(d);
      if (!r.exdates.has(key) && !overridden.has(`${r.uid}|${key}`)) show(r, d, span);
      return true;
    };
    const sod = Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth(), t0.getUTCDate()); const tod = t0.getTime() - sod;
    const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) + tod);
    let guard = 0;
    if (freq === "DAILY") { for (let k = 0; guard++ < 4000; k += step) if (!emit(addDays(t0, k))) break; }
    else if (freq === "WEEKLY") {
      const want = days.length ? days.map((x) => WD.indexOf(x.slice(-2))) : [t0.getUTCDay()];
      const wk0 = addDays(new Date(sod), -t0.getUTCDay());
      loop: for (let w = 0; guard++ < 1500; w += step) for (const wd of [...want].sort((a, b) => a - b)) { if (!emit(new Date(addDays(wk0, w * 7 + wd).getTime() + tod))) break loop; }
    } else if (freq === "MONTHLY") {
      loop2: for (let k = 0; guard++ < 600; k += step) {
        const y = t0.getUTCFullYear(), m = t0.getUTCMonth() + k; const first = new Date(Date.UTC(y, m, 1)); const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        let picks: number[] = [];
        if (days.length) for (const d of days) { const mm = /^(-?\d+)?([A-Z]{2})$/.exec(d); if (!mm) continue; const wd = WD.indexOf(mm[2]); const ord = mm[1] ? +mm[1] : 0; const all: number[] = []; for (let x = 1; x <= dim; x++) if ((first.getUTCDay() + x - 1) % 7 === wd) all.push(x); const pick = ord > 0 ? all[ord - 1] : ord < 0 ? all[all.length + ord] : undefined; if (ord === 0) picks.push(...all); else if (pick) picks.push(pick); }
        else if (rule.BYMONTHDAY) picks = rule.BYMONTHDAY.split(",").map(Number).map((x) => (x < 0 ? dim + 1 + x : x));
        else picks = [t0.getUTCDate()];
        for (const d of picks.filter((x) => x >= 1 && x <= dim).sort((a, b) => a - b)) if (!emit(at(y, m, d))) break loop2;
      }
    } else if (freq === "YEARLY") { for (let k = 0; guard++ < 100; k += step) if (!emit(at(t0.getUTCFullYear() + k, t0.getUTCMonth(), t0.getUTCDate()))) break; }
    else show(r, t0, span);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).slice(0, max);
}

/** Turn what a person typed (a calendar id, or an iCal link) into the one URL we are willing to fetch, or null. */
export function googleIcsUrl(src: string): string | null {
  const s = src.trim().replace(/^webcal:\/\//i, "https://");
  if (!s) return null;
  if (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^?#\s]+\.ics(\?[^#\s]*)?$/i.test(s)) return s;
  const embed = /^https:\/\/calendar\.google\.com\/calendar\/(?:u\/\d+\/)?embed\?(?:[^#\s]*&)?src=([^&#\s]+)/i.exec(s);
  if (embed) return googleIcsUrl(decodeURIComponent(embed[1]));
  if (/^[A-Za-z0-9._%+@#-]+$/.test(s)) return `https://calendar.google.com/calendar/ical/${encodeURIComponent(s)}/public/basic.ics`;
  return null;
}

/** The link that makes Google Calendar offer to add a public calendar to the visitor's own calendars, from a calendar id, a public iCal link or an embed link. A private iCal address (it contains a secret) gives null: it must never be put on a public page. */
export function googleSubscribeUrl(src: string): string | null {
  const s = src.trim().replace(/^webcal:\/\//i, "https://"); if (!s) return null;
  let id = "";
  const ical = /^https:\/\/calendar\.google\.com\/calendar\/ical\/([^/?#\s]+)\/(public|private[^/]*)\/[^?#\s]*\.ics/i.exec(s);
  if (ical) { if (!/^public$/i.test(ical[2])) return null; id = decodeURIComponent(ical[1]); }
  else { const embed = /^https:\/\/calendar\.google\.com\/calendar\/(?:u\/\d+\/)?embed\?(?:[^#\s]*&)?src=([^&#\s]+)/i.exec(s); if (embed) id = decodeURIComponent(embed[1]); else if (/^[A-Za-z0-9._%+@#-]+$/.test(s)) id = decodeURIComponent(s); }
  return id ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(id)}` : null;
}
