import { type Site, api } from "../api.ts";
import { useState, useEffect } from "react";
import { Button } from "../ui/index.ts";

type SpeedMetric = { id: string; label: string; display: string; rating: string };
type SpeedView = { engine?: string; url: string; strategy: string; at: number; score: number | null; metrics: SpeedMetric[]; field: Record<string, string> | null; fixes: { id: string; title: string; plain: string }[] };
const RATING_TEXT: Record<string, string> = { good: "Good", "needs-work": "Needs work", poor: "Poor", unknown: "No data" };
const SCORE_VERDICT: Record<string, string> = { good: "Fast", "needs-work": "Needs work", poor: "Slow", unknown: "No score" };
/** What each number means, in words a site owner can use. */
const METRIC_HELP: Record<string, string> = {
  lcp: "How long until the biggest thing on the page (usually a photo or headline) appears.",
  cls: "How much the page jumps around while it loads. 0 means nothing moved.",
  tbt: "How long the page ignores taps and clicks because it is busy running code.",
  fcp: "How long until anything at all shows on the screen.",
};
/** The number each fix mostly improves, so a fix can be tied to the row above. */
const FIX_METRIC: Record<string, string> = {
  "largest-contentful-paint-element": "lcp", "modern-image-formats": "lcp", "uses-optimized-images": "lcp", "uses-responsive-images": "lcp", "server-response-time": "lcp", "offscreen-images": "lcp",
  "unsized-images": "cls", "layout-shift-elements": "cls",
  "unused-javascript": "tbt", "third-party-summary": "tbt",
  "render-blocking-resources": "fcp", "font-display": "fcp", "uses-text-compression": "fcp", "unused-css-rules": "fcp",
};
const METRIC_SHORT: Record<string, string> = { lcp: "Largest paint", cls: "Layout shift", tbt: "Blocking time", fcp: "First paint" };
const RANK: Record<string, number> = { poor: 0, "needs-work": 1, unknown: 2, good: 3 };
const ratingOf = (score: number | null) => (score === null ? "unknown" : score >= 90 ? "good" : score >= 50 ? "needs-work" : "poor");

export function SpeedPage({ site, onClose }: { site: Site; onClose: () => void }) {
  const [strategy, setStrategy] = useState<"mobile" | "desktop">("mobile"); const [saved, setSaved] = useState<Record<string, SpeedView>>({}); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [engine, setEngine] = useState("builtin");
  useEffect(() => { api.get<Record<string, SpeedView>>(`/api/sites/${site.id}/speed`).then(setSaved).catch(() => {}); api.get<{ speedEngine?: string }>("/api/capabilities").then((c) => setEngine(c.speedEngine ?? "builtin")).catch(() => {}); }, [site.id]);
  const run = async () => { setBusy(true); setErr(""); try { const r = await api.post<SpeedView>(`/api/sites/${site.id}/speed?strategy=${strategy}`); setSaved((s) => ({ ...s, [strategy]: r })); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const r = saved[strategy];
  const rating = r ? ratingOf(r.score) : "unknown";
  // Worst rows first; the stable sort keeps Lighthouse's own order inside a group.
  const metrics = r ? [...r.metrics].sort((a, b) => RANK[a.rating] - RANK[b.rating]) : [];
  const engineNote = r?.engine === "builtin" ? " · built-in test" : r && (r.engine === "google" || !r.engine) ? " · Google" : "";
  return (
    <section className="wspage speedpage" aria-label={`Speed test for ${site.name}`}>
      <div><Button variant="ghost" onClick={onClose}>← Back to sites</Button></div>
      <h2>Speed test — {site.name}</h2>
      <p className="muted small">{engine === "google" ? <>Uses Google PageSpeed Insights on {site.ghostUrl}.</> : <>Opens {site.ghostUrl} in a browser on this server, slowed down to {strategy === "mobile" ? "a phone on a mobile connection" : "an ordinary home connection"}. Nothing is sent to Google.</>} It takes up to a minute. Nothing is changed.</p>
      <div className="speed-bar">
        <label>Device <select value={strategy} onChange={(e) => setStrategy(e.target.value as "mobile" | "desktop")} disabled={busy}><option value="mobile">Phone</option><option value="desktop">Computer</option></select></label>
        <Button variant="primary" onClick={run} busy={busy}>{busy ? "Testing…" : r ? "Test again" : "Run speed test"}</Button>
        {r && <span className="muted small speed-when">Last run {new Date(r.at).toLocaleString()}{engineNote}</span>}
      </div>
      {busy && <div className="speed-progress" role="status"><div className="speed-progress-bar" aria-hidden="true" /><p className="muted small">Testing, this takes up to a minute. You can leave this page open.</p></div>}
      {err && <p className="err" role="alert">{err}</p>}
      {r && <div className={"speed" + (busy ? " is-stale" : "")}>
        <div className={"speed-card s-" + rating}>
          <p className="speed-score" aria-label={`Score ${r.score ?? "unknown"} out of 100`}><b>{r.score ?? "–"}</b><span className="muted"> / 100</span></p>
          <div className="speed-summary">
            <p className="speed-verdict">{SCORE_VERDICT[rating]}</p>
            <p className="muted small">{strategy === "mobile" ? "On a phone" : "On a computer"} · {new Date(r.at).toLocaleDateString()}</p>
            {r.engine === "builtin" && <p className="muted small">Measured by this server's own browser, so the score follows Lighthouse's scale but is not the same number Google would show. Run it more than once: a single run can vary.</p>}
          </div>
        </div>
        <ul className="speed-metrics">{metrics.map((m) => <li key={m.id} className={"s-" + m.rating}><span className="speed-name">{m.label}<span className="muted small">{METRIC_HELP[m.id]}</span></span><b>{m.display || "–"}</b><span className="speed-pill">{RATING_TEXT[m.rating]}</span></li>)}</ul>
        {r.field && <p className="muted small">What real visitors experience (Google's data): {(["lcp", "cls", "inp"] as const).filter((k) => r.field![k] && r.field![k] !== "unknown").map((k) => `${k.toUpperCase()} ${RATING_TEXT[r.field![k]].toLowerCase()}`).join(" · ") || "not enough visits yet"}</p>}
        <h3>What to fix first</h3>
        {r.fixes.length ? <ol className="speed-fixes">{r.fixes.map((f, i) => { const mid = FIX_METRIC[f.id]; const mr = r.metrics.find((m) => m.id === mid)?.rating; return <li key={f.id} className={"speed-fix" + (mr === "poor" || mr === "needs-work" ? " s-" + mr : "")}><span className="speed-fix-n" aria-hidden="true">{i + 1}</span><div><b>{f.title}</b>{mid && <span className="speed-tag">Affects {METRIC_SHORT[mid]}</span>}<p className="muted">{f.plain}</p></div></li>; })}</ol> : <p className="muted">Nothing on our short list needs attention.</p>}
      </div>}
    </section>
  );
}
