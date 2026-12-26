import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Button, Modal } from "../ui/index.ts";
import { DONE_KEEP_MS, PRIORITIES, STAGES, ago, dueLabel, dueToInput, inputToDue, isOverdue, type Entry, type Person, type Priority, type StageId } from "./inbox.ts";

type Patch = { stage?: StageId; assignee?: string | null; dueAt?: number | null; priority?: Priority };
type Note = { id: string; author: string; body: string; created: number };
const stageLabel = (s: StageId) => STAGES.find((x) => x.id === s)?.label ?? s;

/** The entry's first two filled fields, as a card title and line. */
const summary = (e: Entry, fields: { name: string; label: string }[]) => fields.map((f) => e.data[f.name]).filter(Boolean).slice(0, 2) as string[];

/** Stage, priority and who it is with, as small badges (shared by the cards and the list). */
export function EntryBadges({ e }: { e: Entry }) {
  return <>
    {e.priority !== "normal" && <span className={`ebadge ebadge--${e.priority}`}>{e.priority === "high" ? "High" : "Low"}</span>}
    {e.assignee && <span className="ebadge" title="Assigned to">{e.assignee.name}</span>}
    {e.dueAt !== null && <span className={isOverdue(e) ? "ebadge ebadge--overdue" : "ebadge"}>{isOverdue(e) ? "Overdue · " : "Due "}{dueLabel(e.dueAt)}</span>}
    {e.notes > 0 && <span className="ebadge">{e.notes} {e.notes === 1 ? "note" : "notes"}</span>}
  </>;
}

/** Everything about following up one entry: stage, who has it, due date, priority and notes. */
export function EntryDetail({ formId, entry, fields, people, onClose, onChange }: { formId: string; entry: Entry; fields: { name: string; label: string }[]; people: Person[]; onClose: () => void; onChange: (patch: Patch) => Promise<void> }) {
  const [notes, setNotes] = useState<Note[] | null>(null); const [text, setText] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const url = `/api/forms/${formId}/submissions/${entry.id}/notes`;
  const load = async () => { try { setNotes((await api.get<{ notes: Note[] }>(url)).notes); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { void load(); }, [entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => { if (!text.trim()) return; setBusy(true); setErr(""); try { await api.post(url, { body: text }); setText(""); await load(); await onChange({}); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const set = async (p: Patch) => { setErr(""); try { await onChange(p); } catch (e) { setErr((e as Error).message); } };
  const assigneeGone = entry.assignee && !people.some((p) => p.id === entry.assignee!.id);
  return <Modal label="Follow up on this entry" onClose={onClose} size="md">
    <h3>Follow up</h3>
    <dl className="inboxfields">{fields.filter((f) => entry.data[f.name]).map((f) => <div key={f.name}><dt className="muted small">{f.label}</dt><dd>{entry.data[f.name]}</dd></div>)}</dl>
    <div className="trackgrid">
      <label>Stage<select value={entry.stage} onChange={(e) => void set({ stage: e.target.value as StageId })}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label>Assigned to<select value={entry.assignee?.id ?? ""} onChange={(e) => void set({ assignee: e.target.value || null })}>
        <option value="">Nobody</option>{assigneeGone && <option value={entry.assignee!.id}>{entry.assignee!.name} (no access)</option>}{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Due<input type="date" value={dueToInput(entry.dueAt)} onChange={(e) => void set({ dueAt: inputToDue(e.target.value) })} /></label>
      <label>Priority<select value={entry.priority} onChange={(e) => void set({ priority: e.target.value as Priority })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    </div>
    <h4>Notes</h4>
    <p className="muted small">Only people with access to this site see notes, never the visitor.</p>
    {notes === null ? <p className="muted small">Loading…</p> : !notes.length ? <p className="muted small">No notes yet.</p> : <ul className="enotes">{notes.map((n) => <li key={n.id}><span className="muted small"><b>{n.author}</b> · {ago(n.created)}</span><p>{n.body}</p></li>)}</ul>}
    <label className="ui-sr" htmlFor="entry-note">New note</label>
    <textarea id="entry-note" rows={3} maxLength={2000} placeholder="What was said or done" value={text} onChange={(e) => setText(e.target.value)} />
    {err && <p className="error" role="alert">{err}</p>}
    <div className="row"><Button variant="primary" busy={busy} disabled={!text.trim()} onClick={() => void add()}>Add note</Button>
      {entry.data.email && <a className="btn" href={`mailto:${encodeURIComponent(entry.data.email).replace(/%40/g, "@")}`}>Reply by email</a>}
      <span className="inboxhead-sp" /><Button onClick={onClose}>Close</Button></div>
  </Modal>;
}

/** One column per stage. Drag a card to another column, or open it and pick the stage (works on a phone and with the keyboard). */
export function EntryBoard({ formId, entries, fields, people, onPatch }: { formId: string; entries: Entry[]; fields: { name: string; label: string }[]; people: Person[]; onPatch: (id: string, patch: Patch) => Promise<void> }) {
  const [who, setWho] = useState(""); const [overdueOnly, setOverdueOnly] = useState(false); const [older, setOlder] = useState(false);
  const [drag, setDrag] = useState<string | null>(null); const [over, setOver] = useState<StageId | null>(null); const [openId, setOpenId] = useState<string | null>(null);
  const now = Date.now();
  const visible = entries.filter((e) => (who === "" || (who === "-" ? !e.assignee : e.assignee?.id === who)) && (!overdueOnly || isOverdue(e, now)));
  const hiddenDone = visible.filter((e) => e.stage === "done" && now - e.stageAt > DONE_KEEP_MS).length;
  const open = entries.find((e) => e.id === openId) ?? null;
  const drop = (stage: StageId) => { const id = drag; setDrag(null); setOver(null); const e = entries.find((x) => x.id === id); if (e && e.stage !== stage) void onPatch(e.id, { stage }); };
  return <div className="eboard">
    <div className="row eboardbar">
      <label>Assigned to<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option><option value="-">Nobody</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="row"><input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} /> Overdue only</label>
    </div>
    <div className="ecols">{STAGES.map((s) => {
      const items = visible.filter((e) => e.stage === s.id && (s.id !== "done" || older || now - e.stageAt <= DONE_KEEP_MS));
      return <section key={s.id} className={over === s.id ? "ecol is-over" : "ecol"} aria-label={s.label} onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s.id); } }} onDragLeave={() => setOver((o) => (o === s.id ? null : o))} onDrop={(e) => { e.preventDefault(); drop(s.id); }}>
        <h4>{s.label} <span className="count">{items.length}</span></h4>
        <ul className="ecards">{items.map((e) => {
          const [a, b] = summary(e, fields);
          return <li key={e.id} className={drag === e.id ? "ecard is-dragging" : "ecard"} draggable onDragStart={() => setDrag(e.id)} onDragEnd={() => { setDrag(null); setOver(null); }}>
            <Button variant="ghost" onClick={() => setOpenId(e.id)} aria-label={`Open entry from ${a ?? ago(e.created)}`}>
              <span className="ecardbody"><b>{a ?? "Entry"}</b>{b && <span className="muted small ecardline">{b}</span>}
                <span className="muted small">{ago(e.created)}</span><span className="ebadges"><EntryBadges e={e} /></span></span></Button>
          </li>; })}</ul>
        {s.id === "done" && hiddenDone > 0 && <Button size="sm" variant="link" onClick={() => setOlder(!older)}>{older ? "Hide" : `Show ${hiddenDone} older than 30 days`}</Button>}
      </section>; })}</div>
    {open && <EntryDetail formId={formId} entry={open} fields={fields} people={people} onClose={() => setOpenId(null)} onChange={(p) => onPatch(open.id, p)} />}
  </div>;
}
