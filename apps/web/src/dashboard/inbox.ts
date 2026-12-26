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
