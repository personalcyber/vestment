<<<<<<< HEAD
import { useState } from "react";
import { Button } from "../ui/index.ts";
import { ago, formName, type Inbox } from "./inbox.ts";

const ROWS = 4; const KEY = "gb-inbox-collapsed";
const stored = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** What is new on the forms, above the site table: one row per form with its unread count and the latest entry. Nothing renders when the caller can read no forms. */
export function InboxStrip({ inbox, onOpen }: { inbox: Inbox | null; onOpen: (formId?: string) => void }) {
  const [collapsed, setCollapsed] = useState(stored);
  if (!inbox?.forms.length) return null;
  const toggle = () => { setCollapsed(!collapsed); try { localStorage.setItem(KEY, collapsed ? "0" : "1"); } catch { /* storage unavailable: it just won't be remembered */ } };
  const rows = inbox.forms.slice(0, ROWS); const more = inbox.forms.length - rows.length;
  return (
    <section className={`dpanel inboxstrip${collapsed ? " is-collapsed" : ""}`} aria-labelledby="inbox-h">
      <h2><Button variant="ghost" size="sm" iconOnly={collapsed ? "chevron-right" : "chevron-down"} aria-expanded={!collapsed} aria-controls="inbox-list" aria-label={collapsed ? "Show form entries" : "Hide form entries"} onClick={toggle} /><span id="inbox-h">New form entries</span>{inbox.newTotal > 0 && <span className="count" aria-label={`${inbox.newTotal} new`}>{inbox.newTotal} new</span>}
        <span className="inboxhead-sp" /><span className="muted small">{inbox.newTotal > 0 ? "since you last looked" : "Nothing new"}</span>
        <Button onClick={() => onOpen()}>Open inbox{more > 0 ? ` (${inbox.forms.length} forms)` : ""}</Button></h2>
      <ul id="inbox-list" className="inboxlist" hidden={collapsed}>{rows.map((f) => (
=======
import { Button } from "../ui/index.ts";
import { ago, formName, type Inbox } from "./inbox.ts";

const ROWS = 4;

/** What is new on the forms, above the site table: one row per form with its unread count and the latest entry. Nothing renders when the caller can read no forms. */
export function InboxStrip({ inbox, onOpen }: { inbox: Inbox | null; onOpen: (formId?: string) => void }) {
  if (!inbox?.forms.length) return null;
  const rows = inbox.forms.slice(0, ROWS); const more = inbox.forms.length - rows.length;
  return (
    <section className="dpanel inboxstrip" aria-labelledby="inbox-h">
      <h2><span id="inbox-h">New form entries</span>{inbox.newTotal > 0 && <span className="count" aria-label={`${inbox.newTotal} new`}>{inbox.newTotal} new</span>}
        <span className="inboxhead-sp" /><span className="muted small">{inbox.newTotal > 0 ? "since you last looked" : "Nothing new since you last looked"}</span>
        <Button onClick={() => onOpen()}>Open inbox{more > 0 ? ` (${inbox.forms.length} forms)` : ""}</Button></h2>
      <ul className="inboxlist">{rows.map((f) => (
>>>>>>> origin/claude/project-thread-dvep9g
        <li key={f.formId} className={f.newCount > 0 ? "inboxrow is-new" : "inboxrow"}>
          <span className="inboxdot" aria-hidden="true" />
          <span className="inboxbody"><b>{formName(f)}</b><span className="muted small"> · {f.siteName}</span>
            <span className="muted inboxprev">{f.latest ? (f.latest.preview || "Entry with no text") : "No entries yet"}</span></span>
          {f.newCount > 0 && <span className="count">{f.newCount} new</span>}
          <span className="muted small nw">{f.latest ? ago(f.latest.at) : ""}</span>
          <Button variant={f.newCount > 0 ? "primary" : undefined} aria-label={`Open ${formName(f)} on ${f.siteName}`} onClick={() => onOpen(f.formId)}>Open</Button>
        </li>))}</ul>
    </section>
  );
}
