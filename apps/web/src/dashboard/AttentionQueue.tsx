import { Button, EmptyState } from "../ui/index.ts";
import { shortDate, type Attention, type DeployRow } from "./overview.ts";

/** Problems the dashboard already knows about, worst first. Each one says where to fix it. */
export function AttentionQueue({ items, onAct }: { items: Attention[]; onAct: (a: Attention) => void }) {
  return (
    <section className="dpanel" aria-labelledby="attn-h">
      <h2 id="attn-h">Needs attention{items.length > 0 && <span className="count" aria-label={`${items.length} items`}>{items.length}</span>}</h2>
      {items.length ? <ul className="attnlist">{items.map((a) => (
        <li key={a.id} className={`attn attn-${a.level}`}>
          <b>{a.title}</b><span className="muted small">{a.siteName}</span>
          <Button variant="link" onClick={() => onAct(a)}>{a.action}</Button>
        </li>))}</ul> : <EmptyState small>Nothing needs attention.</EmptyState>}
    </section>
  );
}

export function RecentDeploys({ rows }: { rows: DeployRow[] }) {
  return (
    <section className="dpanel" aria-labelledby="deps-h">
      <h2 id="deps-h">Recent deploys</h2>
      {rows.length ? <ul className="deplist">{rows.map((d, i) => (
        <li key={`${d.themeId}:${d.at}:${i}`}><span><b>{d.themeName}</b> to {d.siteName}{d.status.startsWith("done") ? "" : <span className="muted small"> ({d.status.replace(/_/g, " ")})</span>}</span><span className="muted small">{shortDate(d.at)}</span></li>))}</ul>
        : <EmptyState small>Nothing has been deployed from here yet.</EmptyState>}
    </section>
  );
}
