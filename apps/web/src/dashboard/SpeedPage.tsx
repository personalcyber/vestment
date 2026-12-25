import { type Site, api } from "../api.ts";
import { useState, useEffect } from "react";
import { Button } from "../ui/index.ts";

type SpeedMetric = { id: string; label: string; display: string; rating: string };
type SpeedView = { engine?: string; url: string; strategy: string; at: number; score: number | null; metrics: SpeedMetric[]; field: Record<string, string> | null; fixes: { id: string; title: string; plain: string }[] };
const RATING_TEXT: Record<string, string> = { good: "Good", "needs-work": "Needs work", poor: "Poor", unknown: "No data" };

export function SpeedPage({ site, onClose }: { site: Site; onClose: () => void }) {
  const [strategy, setStrategy] = useState<"mobile" | "desktop">("mobile"); const [saved, setSaved] = useState<Record<string, SpeedView>>({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [engine, setEngine] = useState("builtin");
  useEffect(() => { api.get<Record<string, SpeedView>>(`/api/sites/${site.id}/speed`).then(setSaved).catch(() => {}); api.get<{ speedEngine?: string }>("/api/capabilities").then((c) => setEngine(c.speedEngine ?? "builtin")).catch(() => {}); }, [site.id]);
  const run = async () => { setBusy(true); setErr(""); try { const r = await api.post<SpeedView>(`/api/sites/${site.id}/speed?strategy=${strategy}`); setSaved((s) => ({ ...s, [strategy]: r })); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const r = saved[strategy];
  return (
    <section className="wspage" aria-label={`Speed test for ${site.name}`}>
      <div><Button variant="ghost" onClick={onClose}>← Back to sites</Button></div>
      <h2>Speed test — {site.name}</h2>
      <p className="muted small">{engine === "google" ? <>Uses Google PageSpeed Insights on {site.ghostUrl}.</> : <>Opens {site.ghostUrl} in a browser on this server, slowed down to {strategy === "mobile" ? "a phone on a mobile connection" : "an ordinary home connection"}. Nothing is sent to Google.</>} It takes up to a minute. Nothing is changed.</p>
      <div className="row wrap"><label>Device <select value={strategy} onChange={(e) => setStrategy(e.target.value as "mobile" | "desktop")}><option value="mobile">Phone</option><option value="desktop">Computer</option></select></label>
        <Button variant="primary" onClick={run} disabled={busy}>{busy ? "Testing…" : r ? "Test again" : "Run speed test"}</Button>
        {r && <span className="muted small">{new Date(r.at).toLocaleString()}{r.engine === "builtin" ? " · built-in test" : r.engine === "google" || !r.engine ? " · Google" : ""}</span>}</div>
      {err && <p className="err" role="alert">{err}</p>}
      {r && <div className="speed">
        <p className={"speed-score s-" + (r.score === null ? "unknown" : r.score >= 90 ? "good" : r.score >= 50 ? "needs-work" : "poor")} aria-label={`Score ${r.score ?? "unknown"} out of 100`}><b>{r.score ?? "–"}</b><span className="muted"> / 100</span></p>
        {r.engine === "builtin" && <p className="muted small">Measured by this server's own browser, so the score follows Lighthouse's scale but is not the same number Google would show. Run it more than once: a single run can vary.</p>}
        <ul className="speed-metrics">{r.metrics.map((m) => <li key={m.id} className={"s-" + m.rating}><span>{m.label}</span><b>{m.display || "–"}</b><span className="speed-pill">{RATING_TEXT[m.rating]}</span></li>)}</ul>
        {r.field && <p className="muted small">What real visitors experience (Google's data): {(["lcp", "cls", "inp"] as const).filter((k) => r.field![k] && r.field![k] !== "unknown").map((k) => `${k.toUpperCase()} ${RATING_TEXT[r.field![k]].toLowerCase()}`).join(" · ") || "not enough visits yet"}</p>}
        <h3>What to fix first</h3>
        {r.fixes.length ? <ol className="speed-fixes">{r.fixes.map((f) => <li key={f.id}><b>{f.title}</b><br /><span className="muted">{f.plain}</span></li>)}</ol> : <p className="muted">Nothing on our short list needs attention.</p>}
      </div>}
    </section>
  );
}
