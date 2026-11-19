/** Small, dependency-free date and time helpers for the editor's pickers. */
const pad = (n: number): string => String(n).padStart(2, "0");
export const isIsoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
/** "7:30 pm", "7pm", "7 PM", "19:30" or "7:30" (24-hour) to "HH:MM"; null for anything else (a range, a word…). */
export function parseClock(text: string): string | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:([ap])\.?\s*m\.?)?\s*$/i.exec(text); if (!m) return null;
  let h = Number(m[1]); const min = m[2] === undefined ? 0 : Number(m[2]); const ap = m[3]?.toLowerCase();
  if (min > 59) return null; if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === "p" ? 12 : 0); } else if (h > 23 || (m[2] === undefined)) return null;
  return `${pad(h)}:${pad(min)}`;
}
/** "19:30" to "7:30 pm", the way the theme and Google Calendar events write times. */
export function formatClock(hhmm: string): string { const [h, m] = hhmm.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`; }
/** The value of a month input ("2027-03") for a year and a month number, and back. */
export const monthValue = (year: number, month: number): string => `${String(year).padStart(4, "0")}-${pad(month)}`;
export function parseMonth(v: string): { year: number; month: number } | null { const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(v); return m ? { year: Number(m[1]), month: Number(m[2]) } : null; }
