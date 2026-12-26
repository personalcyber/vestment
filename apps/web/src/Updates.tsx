import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, Button } from "./ui/index.ts";
import { api } from "./api.ts";

type Latest = { release?: { tag: string; name: string; notes: string; url: string; publishedAt: string | null }; sha?: string; message?: string; date?: string | null; url?: string; relation?: string; ahead?: number; commits?: { sha: string; message: string; date: string | null }[]; error?: string; disabled?: boolean };
type Status = {
  current: { version: string; commit: string; built: string; release: string }; repo: string; branch: string; channel: "weekly" | "source"; changelog: string; latest: Latest; available: boolean; downgrade: boolean;
  watcher: { active: boolean; lastSeen: string | null }; state: "idle" | "requested" | "running" | "done" | "failed"; requestedAt: string | null;
  last: { state: string; step: string; from: string; to: string; message: string; finishedAt: string } | null; log: string[];
};
const short = (s?: string) => (s ? s.slice(0, 7) : "unknown");
const when = (t?: string | null) => (t ? new Date(t).toLocaleString() : "");

export function Updates() {
  const [st, setSt] = useState<Status | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [restarting, setRestarting] = useState(false);
  const [sure, setSure] = useState(false); const timer = useRef<number | undefined>(undefined);
  const load = useCallback(async (refresh = false) => {
    try { const s = await api.get<Status>(`/api/update/status${refresh ? "?refresh=1" : ""}`); setSt(s); setErr(""); setRestarting(false); return s; }
    catch (e) { if (st && (st.state === "running" || st.state === "requested")) setRestarting(true); else setErr((e as Error).message); return undefined; }
  }, [st]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const active = st?.state === "requested" || st?.state === "running" || restarting;
  useEffect(() => { if (!active) return; timer.current = window.setInterval(() => { void load(); }, 3000); return () => window.clearInterval(timer.current); }, [active, load]);
  const choose = async (channel: string) => {
    setBusy(true); setErr("");
    try { await api.put("/api/update/channel", { channel }); await load(true); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const go = async () => {
    setBusy(true); setErr(""); setSure(false);
    try { const r = await api.raw("/api/update/request", {}); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`); await load(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (!st) return <p className="muted">{err || "Checking…"}</p>;
  const l = st.latest; const finished = st.state === "done" || st.state === "failed";
  const status = l.error || l.disabled ? null : st.downgrade ? { tone: "warn", text: "Older release" } : st.available ? { tone: "ok", text: "Update available" } : l.relation === "identical" ? { tone: "ok", text: "Up to date" } : null;
  return (<div className="updpage">
    <p className="muted updintro">Update this install from GitHub ({st.repo}). The editor restarts and is unavailable for about a minute; if the new version does not start, the previous one is restored automatically. Your data is not touched. <a href={st.changelog} target="_blank" rel="noreferrer noopener">Changelog</a></p>
    <label className="updchannel">Update channel<select aria-label="Update channel" value={st.channel} disabled={busy || active} onChange={(e) => void choose(e.target.value)}>
      <option value="weekly">Weekly (the latest weekly release; more settled)</option><option value="source">Latest source (the tip of {st.branch}; newest, least settled)</option></select></label>
    <div className="updgrid">
      <section className="card updcard" aria-labelledby="upd-now">
        <h3 id="upd-now">Running now</h3>
        <dl className="updfacts">
          <dt>Channel</dt><dd>{st.current.release ? <>Weekly <code>{st.current.release}</code></> : <>Source</>}</dd>
          <dt>Version</dt><dd>{st.current.version || "?"}</dd>
          <dt>Commit</dt><dd>{st.current.commit ? <code>{short(st.current.commit)}</code> : <span className="muted">unknown (this build was not made by the installer or updater)</span>}</dd>
          {st.current.built && <><dt>Built</dt><dd>{when(st.current.built)}</dd></>}
        </dl>
      </section>
      <section className="card updcard" aria-labelledby="upd-gh">
        <h3 id="upd-gh">On GitHub{status && <span className="updbadge" data-tone={status.tone}>{status.text}</span>}</h3>
        {l.disabled && <p className="muted">Update checks are switched off (VESTMENT_UPDATE_CHECK=0).</p>}
        {l.error && <p className="error" role="alert">{l.error}</p>}
        <dl className="updfacts">
          {l.release && <><dt>Latest weekly</dt><dd><b>{l.release.tag}</b>{l.release.publishedAt && <span className="muted"> · {when(l.release.publishedAt)}</span>} {l.release.url && <a href={l.release.url} target="_blank" rel="noreferrer noopener">view</a>}</dd></>}
          {l.sha && <><dt>{l.release ? "Release commit" : "Newest commit"}</dt><dd><code>{short(l.sha)}</code>{l.date && <span className="muted"> · {when(l.date)}</span>}<br />{l.message} {l.url && <a href={l.url} target="_blank" rel="noreferrer noopener">view</a>}</dd></>}
        </dl>
        {l.sha && <>
          {st.available && <p><b>An update is available</b>{l.ahead ? ` (${l.ahead} new change${l.ahead === 1 ? "" : "s"})` : ""}.</p>}
          {!st.available && l.relation === "identical" && <p>You are up to date.</p>}
          {l.relation === "behind" && <p className="muted">This install is ahead of GitHub, so there is nothing to update to.</p>}
          {l.relation === "diverged" && <p className="muted">This install has changes that are not on GitHub, so it cannot be updated automatically.</p>}
        </>}
      </section>
    </div>
    {st.downgrade && <Banner tone="info" role="status"><b>This is an older version than the one you run now.</b> The weekly release is behind your current code, so switching to it goes back to an older commit. Database changes are only ever additive, so an older version normally still runs, but a feature that stored new data may stop working until you update again. A backup of the database is taken first.</Banner>}
    {l.release?.notes && <details className="upddetails"><summary>Release notes</summary><pre className="log">{l.release.notes}</pre></details>}
    {!!l.commits?.length && <details className="upddetails"><summary>What is new ({l.commits.length})</summary><ul>{l.commits.map((c) => <li key={c.sha}><code>{c.sha}</code> {c.message}</li>)}</ul></details>}
    <div className="row updactions"><Button onClick={() => void load(true)} disabled={active}>Check now</Button>
      <Button variant="primary" disabled={busy || active || !(st.available || st.downgrade) || !st.watcher.active} onClick={() => setSure(true)}>{st.downgrade ? "Switch to this release" : "Update now"}</Button></div>
    {sure && <Banner tone="info" role="alertdialog"><p>{st.downgrade ? "Switch" : "Update"} to {l.release ? <b>{l.release.tag}</b> : <code>{short(l.sha)}</code>} now? The editor will be unavailable for a minute or two. Themes you have already deployed to Ghost are not changed; redeploy one to give it the new code.</p>
      <div className="row"><Button variant="primary" onClick={() => void go()}>Yes, update</Button><Button onClick={() => setSure(false)}>Cancel</Button></div></Banner>}
    {!st.watcher.active && <Banner tone="info" role="status"><b>The host updater is not running.</b> One-click updates need a small job on the server that does the pull and rebuild, because the editor itself is not allowed to touch Docker. On the server, in the Vestment folder, run <code>./install.sh --enable-updater</code>, then reload this page.{st.watcher.lastSeen && <span className="muted"> Last seen {when(st.watcher.lastSeen)}.</span>}</Banner>}
    {err && <p className="error" role="alert">{err}</p>}
    {active && <Banner tone="info" role="status">{restarting ? "The editor is restarting… this page keeps checking." : st.state === "requested" ? "Waiting for the host updater to pick this up (it checks every minute)…" : `Updating: ${st.last?.step ?? "starting"}…`}</Banner>}
    {finished && st.last && <p role="status" className={st.state === "done" ? "notice" : "error"}>{st.state === "done" ? "Done: " : "Not updated: "}{st.last.message}{st.last.finishedAt && <span className="muted"> ({when(st.last.finishedAt)})</span>}</p>}
    {st.log.length > 0 && (active || finished) && <details className="upddetails" open={st.state === "failed"}><summary>Log</summary><pre className="log">{st.log.join("\n")}</pre></details>}
  </div>);
}
