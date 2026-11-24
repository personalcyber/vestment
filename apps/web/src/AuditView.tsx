import { useCallback, useEffect, useState } from "react";
import { Button, EmptyRow } from "./ui/index.ts";
import { api, requireReauth } from "./api.ts";

type Item = { id: number; ts: number; actor: string; userId: string | null; action: string; detail: any; siteId: string | null; outcome: string; ipHash?: string | null; ua?: string | null };
type U = { id: string; username: string };
const DAY = 86_400_000;

/** The audit log with filters. `endpoint` is /api/audit (everything) or /api/sites/:id/audit-log; `admin` adds the user filter, verify and export. */
export function AuditView({ endpoint, admin, users = [] }: { endpoint: string; admin: boolean; users?: U[] }) {
  const [items, setItems] = useState<Item[]>([]); const [next, setNext] = useState<number | null>(null); const [open, setOpen] = useState<number | null>(null); const [note, setNote] = useState("");
  const [f, setF] = useState({ user: "", action: "", outcome: "", days: "30" }); const [busy, setBusy] = useState(false);
  const qs = (before?: number) => { const p = new URLSearchParams(); if (f.user) p.set("user", f.user); if (f.action.trim()) p.set("action", f.action.trim()); if (f.outcome) p.set("outcome", f.outcome); if (f.days) p.set("from", String(Date.now() - Number(f.days) * DAY)); if (before) p.set("before", String(before)); return p.toString(); };
  const load = useCallback(async (more = false) => { setBusy(true); try { const r = await api.get<{ items: Item[]; next: number | null }>(`${endpoint}?${qs(more ? next ?? undefined : undefined)}`); setItems(more ? [...items, ...r.items] : r.items); setNext(r.next); } finally { setBusy(false); } }, [endpoint, f, next, items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(false); }, [endpoint, f.user, f.action, f.outcome, f.days]); // eslint-disable-line react-hooks/exhaustive-deps
  const verify = async () => { const r = await api.get<{ ok: boolean; checked: number; brokenAt?: number }>("/api/audit/verify"); setNote(r.ok ? `Chain intact (${r.checked} entries checked).` : `The log was changed: it breaks at entry ${r.brokenAt}.`); };
  const download = async (fmt: "csv" | "json") => {
    const go = () => fetch(`/api/audit/export?format=${fmt}&${qs()}`, { credentials: "same-origin", headers: { "x-gb-csrf": "1" } });
    let res = await go(); if (res.status === 403 && (await res.clone().json().catch(() => ({}))).code === "reauth_required" && (await requireReauth())) res = await go();
    if (!res.ok) { setNote((await res.json().catch(() => ({}))).error ?? "Export failed"); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(await res.blob()); a.download = `audit.${fmt}`; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <div className="auditv">
      <div className="filters">
        {admin && <select aria-label="User" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}><option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.username}</option>)}</select>}
        <input aria-label="Action starts with" placeholder="Action (for example auth. or user.)" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} />
        <select aria-label="Outcome" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })}><option value="">Any outcome</option><option value="ok">ok</option><option value="denied">denied</option><option value="failed">failed</option></select>
        <select aria-label="Period" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}><option value="1">Last day</option><option value="7">Last week</option><option value="30">Last 30 days</option><option value="365">Last year</option><option value="">All time</option></select>
        {admin && <span className="filters-end"><Button onClick={verify}>Verify chain</Button><Button onClick={() => download("csv")}>Export CSV</Button><Button onClick={() => download("json")}>Export JSON</Button></span>}
      </div>
      {note && <p className="small" role="status">{note}</p>}
      <div className="tablewrap"><table className="gb-sub"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Result</th></tr></thead><tbody>
        {items.map((i) => <tr key={i.id} onClick={() => setOpen(open === i.id ? null : i.id)} className="clickable"><td>{new Date(i.ts).toLocaleString()}</td><td>{i.actor}</td><td>{i.action}{open === i.id && <pre className="small">{JSON.stringify({ detail: i.detail, siteId: i.siteId, ipHash: i.ipHash, ua: i.ua }, null, 1)}</pre>}</td><td className={i.outcome === "ok" ? "" : "error"}>{i.outcome}</td></tr>)}
        {!items.length && <EmptyRow colSpan={4} loading={busy}>{busy ? "Loading…" : "Nothing matches."}</EmptyRow>}</tbody></table></div>
      {next !== null && <Button disabled={busy} onClick={() => load(true)}>Load more</Button>}
    </div>
  );
}
