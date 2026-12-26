import { useCallback, useEffect, useState } from "react";
import { api } from "../api.ts";
import { Button, EmptyState, Loading, Tabs, confirmDialog } from "../ui/index.ts";
import { EntryBadges, EntryBoard, EntryDetail } from "./EntryBoard.tsx";
import { STAGES, ago, formName, type Entry, type Inbox, type Person } from "./inbox.ts";

type Entries = { total: number; items: Entry[]; fields: { name: string; label: string }[] };

/** Every form the person may read, with what is new on each. Opening a form lists its entries (new ones marked) and marks it read. `#/workspace/inbox?form=<id>` opens one directly. */
export function InboxPage({ inbox, formId, onSelect, onChanged }: { inbox: Inbox | null; formId: string | null; onSelect: (id: string) => void; onChanged: () => Promise<void> | void }) {
  const [entries, setEntries] = useState<Entries | null>(null); const [since, setSince] = useState(0); const [err, setErr] = useState("");
  // With no form in the address, start on the one with the most new entries and then stay there, even as reading it clears its count and reorders the list.
  const [view, setViewState] = useState<"list" | "board">(() => (localStorage.getItem("gb-entries-view") === "board" ? "board" : "list"));
  const setView = (v: "list" | "board") => { setViewState(v); localStorage.setItem("gb-entries-view", v); };
  const [people, setPeople] = useState<Person[]>([]); const [openId, setOpenId] = useState<string | null>(null);
  const [auto, setAuto] = useState<string | null>(null);
  const first = inbox?.forms.find((f) => f.newCount > 0) ?? inbox?.forms[0];
  useEffect(() => { if (!formId && !auto && first) setAuto(first.formId); }, [formId, auto, first?.formId]); // eslint-disable-line react-hooks/exhaustive-deps
  const id = formId ?? auto ?? undefined; const current = inbox?.forms.find((f) => f.formId === id);
  const loadEntries = useCallback(async (keepSince = false) => {
    if (!id) return; setErr("");
    try {
      const seen = inbox?.forms.find((f) => f.formId === id)?.seenAt ?? 0; if (!keepSince) setSince(seen);
      setEntries(await api.get<Entries>(`/api/forms/${id}/submissions?limit=100`));
    } catch (e) { setErr((e as Error).message); }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps -- the unread marker is read once, when the form is opened
  useEffect(() => { setEntries(null); void loadEntries().then(async () => { if (id && (inbox?.forms.find((f) => f.formId === id)?.newCount ?? 0) > 0) { try { await api.post("/api/inbox/read", { formId: id }); await onChanged(); } catch { /* the count simply stays */ } } }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPeople([]); if (!id) return; api.get<{ users: Person[] }>(`/api/forms/${id}/assignees`).then((r) => setPeople(r.users)).catch(() => {}); }, [id]);
  /** Change stage, assignee, due date or priority; an empty patch only reloads (a note was added). */
  const patchEntry = async (entryId: string, patch: Record<string, unknown>) => {
    if (Object.keys(patch).length) await api.patch(`/api/forms/${id}/submissions/${entryId}`, patch);
    await loadEntries(true); await onChanged();
  };
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await loadEntries(true); await onChanged(); } catch (e) { setErr((e as Error).message); } };
  if (!inbox) return <section className="wspage" aria-labelledby="inbox-page-h"><Loading>Loading the inbox…</Loading></section>;
  return (
    <section className="wspage inboxpage" aria-labelledby="inbox-page-h">
      <h3 id="inbox-page-h" className="ui-sr">Form entries</h3>
      {!inbox.forms.length ? <EmptyState>There are no forms on sites you can read entries for yet.</EmptyState> : <div className="inboxcols">
        <ul className="inboxforms" aria-label="Forms">{inbox.forms.map((f) => (
          <li key={f.formId}><Button variant="ghost" aria-pressed={f.formId === id} onClick={() => onSelect(f.formId)}>
            <span className="inboxbody"><b>{formName(f)}</b><span className="muted small">{f.siteName}</span></span>
            {f.newCount > 0 && <span className="count">{f.newCount} new</span>}</Button></li>))}
          <li><Button disabled={inbox.newTotal === 0} onClick={() => void act(async () => { await api.post("/api/inbox/read", {}); })}>Mark all read</Button></li></ul>
        <div className="inboxentries">
          {err && <p className="error" role="alert">{err}</p>}
          {!entries && !err && <Loading>Loading entries…</Loading>}
          {current && entries && <>
            <div className="row inboxbar"><h3>{formName(current)}</h3><span className="muted small">{entries.total} {entries.total === 1 ? "entry" : "entries"}{entries.total > entries.items.length ? ` · latest ${entries.items.length}` : ""}</span>
              <span className="inboxhead-sp" /><Tabs variant="segmented" label="View" value={view} onChange={setView} items={[{ id: "list", label: "List" }, { id: "board", label: "Board" }]} /><a className="btn" href={`/api/forms/${current.formId}/export.csv`} download>CSV</a></div>
            {!entries.items.length && <EmptyState>Nothing yet.</EmptyState>}
            {view === "board" ? <EntryBoard formId={current.formId} entries={entries.items} fields={entries.fields} people={people} onPatch={patchEntry} /> : <ul className="inboxentrylist">{entries.items.map((r) => (
              <li key={r.id} className={r.created > since ? "inboxentry is-new" : "inboxentry"}>
                <div className="row inboxentryhead"><b>{new Date(r.created).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b><span className="muted small">{ago(r.created)}</span>
                  {r.created > since && <span className="count">New</span>}{r.memberStatus === "unconfirmed" && <span className="muted small">awaiting email confirmation</span>}
                  {r.stage !== "new" && <span className="ebadge">{STAGES.find((x) => x.id === r.stage)?.label}</span>}<EntryBadges e={r} />
                  <span className="inboxhead-sp" />
                  <Button size="sm" onClick={() => setOpenId(r.id)}>Follow up</Button>
                  <Button size="sm" iconOnly="triangle-alert" aria-label="Mark as spam" title="Mark as spam" onClick={() => void act(() => api.post(`/api/forms/${current.formId}/submissions/${r.id}/spam`, {}))} />
                  <Button size="sm" variant="danger" iconOnly="trash-2" aria-label="Delete entry" title="Delete entry" onClick={() => void act(async () => { if (await confirmDialog({ message: "Delete this entry? This cannot be undone.", confirmLabel: "Delete", danger: true })) await api.del(`/api/forms/${current.formId}/submissions/${r.id}`); })} /></div>
                <dl className="inboxfields">{entries.fields.filter((f) => r.data[f.name]).map((f) => <div key={f.name}><dt className="muted small">{f.label}</dt><dd>{r.data[f.name]}</dd></div>)}</dl>
              </li>))}</ul>}
            {view === "list" && openId && entries.items.find((x) => x.id === openId) && <EntryDetail formId={current.formId} entry={entries.items.find((x) => x.id === openId)!} fields={entries.fields} people={people} onClose={() => setOpenId(null)} onChange={(p) => patchEntry(openId, p)} />}</>}
        </div>
      </div>}
    </section>
  );
}
