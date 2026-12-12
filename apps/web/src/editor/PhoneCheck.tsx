import { type PageFinding, runPageChecks } from "../../../../packages/core/src/pagecheck.ts";
import { useState, useRef, useEffect } from "react";
import { api } from "../api.ts";
import { ToolPanel, Button } from "../ui/index.ts";

// ---- Phone check: every page at phone width, checked for what trips up a visitor on a small screen ----
type PageReport = { page: string; label: string; state: "waiting" | "running" | "done" | "error"; sideways?: boolean; findings: PageFinding[]; error?: string };
/** The last finished run per theme, so closing the panel to fix something and coming back doesn't re-load every page. It is stale once the theme changes. */
const lastRun = new Map<string, { version: number; rows: PageReport[] }>();
export function PhoneCheckPanel({ themeId, version, pages, onShow, onClose }: { themeId: string; version: number; pages: [string, string][]; onShow: (page: string, sectionId: string | null) => void; onClose: () => void }) {
  const cached = useRef(lastRun.get(themeId)); const stale = !!cached.current && cached.current.version !== version;
  const [rows, setRows] = useState<PageReport[]>(cached.current?.rows ?? pages.map(([p, l]) => ({ page: p, label: l, state: "waiting", findings: [] })));
  const [run, setRun] = useState(0); const [fresh, setFresh] = useState(!stale); const frame = useRef<HTMLIFrameElement>(null);
  const [cap, setCap] = useState<{ ok: boolean; reason?: string } | null>(null); const [shot, setShot] = useState<{ device: "phone" | "tablet" | "desktop"; scale: 1 | 2; dark: boolean }>({ device: "phone", scale: 2, dark: false }); const [shooting, setShooting] = useState(""); const [shotErr, setShotErr] = useState("");
  useEffect(() => { api.get<{ screenshots: { ok: boolean; reason?: string } }>("/api/capabilities").then((r) => setCap(r.screenshots)).catch(() => setCap({ ok: false, reason: "Couldn't ask the server." })); }, []);
  const download = async (page: string) => {
    setShooting(page); setShotErr("");
    try {
      const res = await fetch(`/api/themes/${themeId}/screenshot`, { method: "POST", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ page, ...shot, full: true }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `The screenshot failed (${res.status})`);
      const blob = await res.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${page}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setShotErr((e as Error).message); }
    setShooting("");
  };
  useEffect(() => {
    if (run === 0 && cached.current) return; // reuse the last run until asked to check again
    let dead = false; const f = frame.current; if (!f) return; setFresh(true);
    const load = (src: string) => new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error("The page took too long to load")), 20000); f.onload = () => { clearTimeout(t); res(); }; f.src = src; });
    void (async () => {
      setRows(pages.map(([p, l]) => ({ page: p, label: l, state: "waiting", findings: [] })));
      for (const [p] of pages) {
        if (dead) return; setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "running" } : x)));
        try {
          await load(`/api/themes/${themeId}/preview/${p}?v=${version}&pc=${run}`); await new Promise((r) => setTimeout(r, 500)); // let fonts, images and scripts settle
          const res = runPageChecks(f.contentWindow as Window); if (dead) return;
          setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "done", sideways: res.sideways, findings: res.findings } : x)));
        } catch (e) { setRows((r) => r.map((x) => (x.page === p ? { ...x, state: "error", error: (e as Error).message } : x))); }
      }
    })();
    return () => { dead = true; };
  }, [run]);
  const done = rows.every((r) => r.state === "done" || r.state === "error"); const total = rows.reduce((n, r) => n + r.findings.length + (r.sideways && !r.findings.some((x) => x.kind === "overflow") ? 1 : 0), 0);
  useEffect(() => { if (done && fresh) lastRun.set(themeId, { version, rows }); }, [done, fresh, rows]);
  const ICON: Record<string, string> = { overflow: "↔", contrast: "◐", "small-target": "☝", "small-text": "A" };
  return <ToolPanel label="Phone check" className="phonecheck" onClose={onClose} intro={<p className="muted small">Loads every page at 390 px wide and looks for sideways scrolling, text that is hard to read, tiny text and buttons too small to tap. It checks the page as it is built now, with sample posts. It doesn't replace holding a real phone.</p>}>
    <iframe ref={frame} title="Phone check page" sandbox="allow-scripts allow-same-origin" tabIndex={-1} aria-hidden="true" className="offscreen-frame" />
    <div className="tp-cols"><div className="tp-side">
    {stale && !fresh && <p className="muted small" role="status">The theme has changed since this check. Check again to see where things stand now.</p>}
    <p role="status" className="small"><b>{done ? (total ? `${total} thing${total === 1 ? "" : "s"} to look at` : "Everything checked looks fine on a phone") : "Checking…"}</b></p>
    {cap && (cap.ok
      ? <div className="row wrap small shotbar"><b>Screenshots</b><label>Size <select value={shot.device} onChange={(e) => setShot({ ...shot, device: e.target.value as "phone" })}><option value="phone">Phone (390 px)</option><option value="tablet">Tablet (820 px)</option><option value="desktop">Desktop (1280 px)</option></select></label>
          <label>Sharpness <select value={shot.scale} onChange={(e) => setShot({ ...shot, scale: Number(e.target.value) as 1 | 2 })}><option value={2}>2× (sharp)</option><option value={1}>1×</option></select></label><label className="check"><input type="checkbox" checked={shot.dark} onChange={(e) => setShot({ ...shot, dark: e.target.checked })} /> Dark mode</label>{shotErr && <span className="err" role="alert">{shotErr}</span>}</div>
      : <p className="muted small">Screenshots are off: {cap.reason}</p>)}
    <div className="row"><Button onClick={() => setRun((n) => n + 1)} disabled={!done}>Check again</Button></div>
    </div>
    <ul className="pcheck">{rows.map((r) => <li key={r.page} className={"pc-" + r.state}>
      <div className="pc-head"><b>{r.label}</b><span className="muted small">{r.state === "waiting" ? "waiting" : r.state === "running" ? "checking…" : r.state === "error" ? r.error : r.findings.length || r.sideways ? `${r.findings.length || 1} to look at` : "✓ fine"}</span>
        {cap?.ok && <Button variant="link" size="sm" disabled={!!shooting} onClick={() => void download(r.page)} title="Download a full-page screenshot">{shooting === r.page ? "Capturing…" : "📷 Screenshot"}</Button>}
        <Button variant="link" size="sm" onClick={() => onShow(r.page, null)}>Open page</Button></div>
      {r.sideways && !r.findings.some((x) => x.kind === "overflow") && <p className="small pc-f">↔ The page scrolls sideways on a phone.</p>}
      {r.findings.length > 0 && <ul>{r.findings.map((f, i) => <li key={i} className="small pc-f"><span aria-hidden="true">{ICON[f.kind]}</span> {f.message}{f.sectionType ? <span className="muted"> · {f.sectionType}</span> : ""} <Button variant="link" size="sm" onClick={() => onShow(r.page, f.sectionId)}>Show</Button></li>)}</ul>}
    </li>)}</ul></div>
  </ToolPanel>;
}
