import { useEffect, useState } from "react";
import { Banner, Button } from "./ui/index.ts";
import { api } from "./api.ts";

const GROUPS = [
  { id: "users", label: "Users and access", note: "Accounts, roles, per-site access, password hashes, authenticator-app secrets, recovery codes and API tokens. Passkeys are not moved: they only work on the domain they were made on, so people add them again." },
  { id: "sites", label: "Sites and their keys", note: "Each connected Ghost site with its Admin API key and staff token." },
  { id: "themes", label: "Themes", note: "Every theme with its undo history and saved versions." },
  { id: "library", label: "Wardrobe and pictures", note: "Saved sections, uploaded pictures and fonts." },
  { id: "submissions", label: "Form entries", note: "Entries visitors sent through forms, waitlists and RSVPs. Usually left behind when moving from a test install." },
  { id: "settings", label: "Settings", note: "AI provider and key, image and logo keys, and the sign-in security policy." },
] as const;
type Result = { dryRun: boolean; inserted: Record<string, number>; skipped: Record<string, number>; warnings: string[] };
const countText = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ") || "nothing";

const MIN_PASS = 12;
/** Restore on a fresh install (setup screen) or import into a running one (Administration). `setup` uses the public first-run route. */
export function ImportForm({ setup, onDone }: { setup?: boolean; onDone?: () => void }) {
  const [file, setFile] = useState<File | null>(null); const [pass, setPass] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [res, setRes] = useState<Result | null>(null);
  const send = async (dryRun: boolean) => {
    if (!file) return; setBusy(true); setErr("");
    try {
      const fd = new FormData(); fd.set("file", file); fd.set("passphrase", pass); if (dryRun) fd.set("dryRun", "1");
      const r = await api.raw(setup ? "/api/auth/setup-import" : "/api/migrate/import", fd); const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Import failed (${r.status})`);
      setRes(j); if (!dryRun) onDone?.();
    } catch (e) { setErr((e as Error).message); setRes(null); } finally { setBusy(false); }
  };
  return (<form className="stack" onSubmit={(e) => { e.preventDefault(); void send(true); }}>
    <label>Bundle file<input type="file" accept=".vestment-bundle,application/octet-stream" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} /></label>
    <label>Passphrase<input type="password" value={pass} onChange={(e) => { setPass(e.target.value); setRes(null); }} autoComplete="off" /></label>
    {err && <p className="error" role="alert">{err}</p>}
    {res && <Banner tone="info" role="status"><b>{res.dryRun ? "Preview, nothing changed yet:" : "Imported:"}</b> {countText(res.inserted)}.{Object.keys(res.skipped).length > 0 && <> Already here, left as they are: {countText(res.skipped)}.</>}{res.warnings.map((w, i) => <div key={i} className="muted small">{w}</div>)}</Banner>}
    <div className="row"><Button variant="primary" type="submit" disabled={busy || !file || !pass}>{busy ? "Working…" : "Preview import"}</Button>
      {res?.dryRun && <Button type="button" disabled={busy} onClick={() => void send(false)}>Import now</Button>}</div>
    {res && !res.dryRun && setup && <p>Done. Sign in with the owner account from the old install.</p>}
  </form>);
}

export function Migrate() {
  const [sum, setSum] = useState<Record<string, Record<string, number>> | null>(null); const [on, setOn] = useState<Record<string, boolean>>({ users: true, sites: true, themes: true, library: true, submissions: false, settings: true });
  const [pass, setPass] = useState(""); const [pass2, setPass2] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { api.get<{ groups: Record<string, Record<string, number>> }>("/api/migrate/summary").then((r) => setSum(r.groups)).catch((e) => setMsg({ ok: false, text: (e as Error).message })); }, []);
  const bad = pass.length < MIN_PASS ? `At least ${MIN_PASS} characters.` : pass !== pass2 ? "The two passphrases differ." : "";
  const doExport = async (e: React.FormEvent) => {
    e.preventDefault(); if (bad) return; setBusy(true); setMsg(null);
    try {
      const r = await api.raw("/api/migrate/export", { passphrase: pass, groups: on }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Export failed (${r.status})`);
      const url = URL.createObjectURL(await r.blob()); const a = document.createElement("a"); a.href = url; a.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "vestment.vestment-bundle"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg({ ok: true, text: "Bundle downloaded. Keep the passphrase safe: without it the file cannot be opened." }); setPass(""); setPass2("");
    } catch (er) { setMsg({ ok: false, text: (er as Error).message }); } finally { setBusy(false); }
  };
  return (<div className="stack">
    <p className="muted">Move this installation to another one, for example from a test install to production. The bundle holds your Ghost keys and other secrets, so it is encrypted with a passphrase you choose, and the new install re-encrypts everything under its own key. Only the owner can do this.</p>
    <h3>Export</h3>
    <form className="stack" onSubmit={doExport}>
      {GROUPS.map((g) => <label key={g.id} className="check mig"><input type="checkbox" checked={!!on[g.id]} onChange={(e) => setOn({ ...on, [g.id]: e.target.checked })} /><span><b>{g.label}</b>{sum && <span className="muted small"> ({countText(sum[g.id] ?? {})})</span>}<span className="muted small block">{g.note}</span></span></label>)}
      <p className="muted small">Not exported: sessions, invitations, passkeys, the audit log (the new install starts its own), deploy history, SEO audit results and 404 reports.</p>
      <label>Passphrase<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></label>
      <label>Repeat passphrase<input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" /></label>
      {pass && bad && <p className="muted small">{bad}</p>}
      <Button variant="primary" type="submit" disabled={busy || !!bad}>{busy ? "Preparing…" : "Download bundle"}</Button>
    </form>
    {msg && <p className={msg.ok ? "notice" : "error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    <h3>Import</h3>
    <p className="muted small">Adds what is in a bundle to this install. Anything that already exists here is left as it is, never overwritten. If the bundle's owner would be a second owner, they are added as an admin.</p>
    <ImportForm />
  </div>);
}
