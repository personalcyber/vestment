import { useEffect, useState } from "react";
import { Button } from "./ui/index.ts";
import { api } from "./api.ts";

type Auto = { enabled: boolean; everyHours: number; mode: "pinned" | "current"; lastRun: number | null; lastStatus: "done" | "unchanged" | "skipped" | "failed" | "paused" | null; lastNote: string | null; fails: number; nextDue: number | null };
const EVERY: [number, string][] = [[1, "Every hour"], [6, "Every 6 hours"], [12, "Every 12 hours"], [24, "Every day"], [168, "Every week"]];
const RESULT: Record<string, string> = { done: "Deployed", unchanged: "Nothing had changed", skipped: "Skipped", failed: "Failed", paused: "Paused" };

/** "Keep this site up to date": redeploys the theme on a schedule, only when what it would build has changed. */
export function AutoDeploy({ themeId, disabled }: { themeId: string; disabled: boolean }) {
  const url = `/api/themes/${themeId}/auto-deploy`;
  const [a, setA] = useState<Auto | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { api.get<Auto>(url).then(setA).catch((e) => setErr(e.message)); }, [url]);
  if (!a) return err ? <p className="error">{err}</p> : null;
  const save = async (patch: Partial<Pick<Auto, "enabled" | "everyHours" | "mode">>) => { const before = a; setErr(""); setA({ ...a, ...patch }); try { setA(await api.put<Auto>(url, patch)); } catch (e) { setA(before); setErr((e as Error).message); } };
  const runNow = async () => { setBusy(true); setErr(""); try { setA(await api.post<Auto>(`${url}/run`, {})); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const paused = !a.enabled && a.lastStatus === "paused";
  return (
    <fieldset className="autodeploy" disabled={disabled}>
      <legend>Keep this site up to date</legend>
      <label className="check"><input type="checkbox" checked={a.enabled} onChange={(e) => save({ enabled: e.target.checked })} /> Redeploy on a schedule (for calendars and event lists)</label>
      {(a.enabled || paused) && <>
        <label>How often<select aria-label="How often" value={a.everyHours} onChange={(e) => save({ everyHours: Number(e.target.value) })}>{EVERY.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        <label>What to publish<select aria-label="What to publish" value={a.mode} onChange={(e) => save({ mode: e.target.value as Auto["mode"] })}>
          <option value="pinned">Only refresh calendar data (the version you last deployed)</option>
          <option value="current">Publish my latest edits too</option></select></label>
      </>}
      {paused && <p className="error">Paused after {a.fails} failed runs. {a.lastNote} <Button type="button" onClick={() => save({ enabled: true })}>Turn back on</Button></p>}
      <p className="muted small">{a.lastRun ? <>Last run {new Date(a.lastRun).toLocaleString()}: <b>{RESULT[a.lastStatus ?? ""] ?? a.lastStatus}</b>{a.lastNote ? `. ${a.lastNote}` : ""}.</> : "Not run yet."}{a.enabled && a.nextDue ? ` Next run ${new Date(a.nextDue).toLocaleString()}.` : ""}</p>
      <p className="muted small">It deploys the theme files to this theme's linked site, only when the result differs from the last deploy. The site's menu, redirects, colours and fonts are left as they are, and a different live theme is never replaced. Moving an install or relinking the theme switches the schedule off.</p>
      <div className="row"><Button type="button" disabled={busy} onClick={runNow}>{busy ? "Running…" : "Run now"}</Button></div>
      {err && <p className="error">{err}</p>}
    </fieldset>
  );
}
