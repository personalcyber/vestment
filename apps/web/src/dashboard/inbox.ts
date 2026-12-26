/** What `GET /api/inbox` returns: every form the caller may read, newest activity and unread counts first. */
export type InboxForm = { formId: string; title: string; type: string; siteId: string | null; siteName: string; newCount: number; total: number; seenAt: number; latest: { at: number; preview: string } | null };
export type Inbox = { forms: InboxForm[]; newTotal: number };

export const formName = (f: { title: string; type: string }) => f.title || f.type;

/** "12 min ago", "3 h ago", else the short date. */
export function ago(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Follow-up stages, in board order. The ids are what the server stores. */
export const STAGES = [{ id: "new", label: "New" }, { id: "contacted", label: "Contacted" }, { id: "in_progress", label: "In progress" }, { id: "waiting", label: "Waiting" }, { id: "done", label: "Done" }] as const;
export type StageId = typeof STAGES[number]["id"];
export const PRIORITIES = [{ id: "low", label: "Low" }, { id: "normal", label: "Normal" }, { id: "high", label: "High" }] as const;
export type Priority = typeof PRIORITIES[number]["id"];
export type Entry = { id: string; data: Record<string, string>; created: number; memberStatus: string | null; stage: StageId; stageAt: number; assignee: { id: string; name: string } | null; dueAt: number | null; priority: Priority; notes: number };
export type Person = { id: string; name: string };
export const DONE_KEEP_MS = 30 * 86400000;

/** A due date is a calendar day: stored at noon UTC so every time zone shows the same day. */
export const dueToInput = (t: number | null) => (t ? new Date(t).toISOString().slice(0, 10) : "");
export const inputToDue = (v: string) => (v ? Date.parse(`${v}T12:00:00Z`) : null);
export const dueLabel = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
/** Overdue means the due day has passed and the entry is not done. */
export const isOverdue = (e: Pick<Entry, "dueAt" | "stage">, now = Date.now()) => e.dueAt !== null && e.stage !== "done" && e.dueAt + 12 * 3600000 < now;
