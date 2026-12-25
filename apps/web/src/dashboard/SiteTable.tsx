import type { ReactNode } from "react";
import { Button, EmptyState } from "../ui/index.ts";
import type { Site } from "../api.ts";
import { connectionOf, shortDate, type LocalConn, type Overview } from "./overview.ts";

type T = { id: string; siteId: string | null; name: string; updated: number; liveOn: { id: string }[] };

/** One row per connected site: its live theme, last deploy, last SEO audit and speed test, connection, and what to do next. */
export function SiteTable({ sites, themes, overview, local, roleOf, onOpen, onSite, onEditConnection, onApply, menu, empty }: {
  sites: Site[]; themes: T[]; overview: Overview | null; local: Record<string, LocalConn>; roleOf: (siteId: string) => string;
  onOpen: (themeId: string) => void; onSite: (siteId: string, tool: "audit" | "speed") => void; onEditConnection: (s: Site) => void; onApply: (s: Site) => void;
  menu: (s: Site) => ReactNode; empty: string;
}) {
  if (!sites.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="stablewrap">
      <table className="stable">
        <thead><tr><th scope="col">Site</th><th scope="col">Live theme</th><th scope="col">Last deploy</th><th scope="col">SEO audit</th><th scope="col">Speed test</th><th scope="col">Actions</th></tr></thead>
        <tbody>{sites.map((s) => {
          const role = roleOf(s.id); const canAct = role !== "viewer"; const o = overview?.sites.find((x) => x.siteId === s.id);
          const mine = themes.filter((t) => t.siteId === s.id); const live = themes.find((t) => t.liveOn.some((x) => x.id === s.id));
          const cur = (live && mine.includes(live) ? live : undefined) ?? [...mine].sort((a, b) => b.updated - a.updated)[0];
          const busy = local[s.id] === "busy"; const conn = connectionOf(o, local[s.id]);
          let host = s.ghostUrl; try { host = new URL(s.ghostUrl).host; } catch { /* keep as typed */ }
          return (
            <tr key={s.id}>
              <th scope="row" className="scell"><b title={s.name}>{s.name}</b>
                <a className="siteurl small" href={s.ghostUrl} target="_blank" rel="noreferrer noopener">{host} ↗</a>
                <span className={`small cstate ${busy ? "" : conn ? (conn.ok ? "ok" : "bad") : "muted"}`} role="status" title={conn?.text}>{busy ? "Testing…" : conn ? (conn.ok ? "Connected" : `Failed: ${conn.text.slice(0, 60)}`) + ` · ${shortDate(conn.at)}` : "Not tested yet"}</span></th>
              <td>{live ? live.name : <span className="muted">Nothing deployed from here</span>}</td>
              <td>{o?.deployedAt ? shortDate(o.deployedAt) : <span className="muted">Never</span>}</td>
              <td>{o?.audit ? <><span className={`pill ${o.audit.fix ? "warn" : "ok"}`}>{o.audit.fix ? `${o.audit.fix} to fix` : "No problems"}</span>{o.audit.improve > 0 && <span className="small muted"> · {o.audit.improve} to improve</span>}<br /><span className="small muted">{shortDate(o.audit.at)} </span></> : <span className="muted">Not run </span>}
                {canAct && <Button variant="link" size="sm" onClick={() => onSite(s.id, "audit")}>{o?.audit ? "Run again" : "Run"}</Button>}</td>
              <td>{o?.speed ? <><b>{o.speed.score ?? "n/a"}</b><br /><span className="small muted">{shortDate(o.speed.at)} </span></> : <span className="muted">Not run </span>}
                {canAct && <Button variant="link" size="sm" onClick={() => onSite(s.id, "speed")}>{o?.speed ? "Run again" : "Run"}</Button>}</td>
              <td><span className="sacts">
                {conn && !conn.ok && role === "manager" ? <Button variant="primary" size="sm" onClick={() => onEditConnection(s)}>Fix connection</Button>
                  : <>{canAct && o?.unpublished && <Button size="sm" onClick={() => onOpen(o.unpublished!.themeId)} title="Open the theme in the editor to deploy its edits">Review and deploy</Button>}
                    {canAct && cur && <Button variant="primary" size="sm" onClick={() => onOpen(cur.id)} title="Open this site’s theme in the editor">Open {cur.name}</Button>}
                    {canAct && !cur && <Button variant="primary" size="sm" onClick={() => onApply(s)} title="Give this site its own copy of a template">Apply a template</Button>}</>}
                {menu(s)}</span></td>
            </tr>);
        })}</tbody>
      </table>
    </div>
  );
}
