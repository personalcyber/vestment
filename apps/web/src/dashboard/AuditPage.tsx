import { type Site, api } from "../api.ts";
import type { Theme, Focus } from "../App.tsx";
import { useState, useEffect } from "react";
import { promptDialog, Tabs, Button } from "../ui/index.ts";

type AIssue = { id: string; severity: "fix" | "improve"; code: string; url: string; type: string; slug?: string; message: string; detail?: string; fixable?: "title" | "meta_description" | "site_description" | "og_image" | "redirect" | "post_alt" | "post_heading"; items?: string[]; resolved?: boolean };
type AReport = { summary: { pages: number; fix: number; improve: number }; issues: AIssue[]; notes: string[] };
type AView = { id: string; status: string; progress: { done: number; total: number }; error?: string; created: number; report?: AReport };
const FIX_LIMIT = { title: 60, meta_description: 160, site_description: 160, og_image: 500, redirect: 300 } as const;
const CODE_LABEL: Record<string, string> = {
  title_missing: "No title", title_long: "Title too long", title_short: "Title too short", meta_description_missing: "No meta description", meta_description_long: "Description too long", meta_description_short: "Description too short",
  h1_missing: "No main heading", h1_multiple: "Several main headings", og_image_missing: "No sharing image", page_noindex: "Set to noindex", img_alt_missing: "Images without alt text", post_img_alt_missing: "Pictures in the post without alt text", post_heading_levels: "Wrong heading levels in the post", placeholder_link: "Links that go nowhere",
  broken_link: "Broken link", page_error: "Page won't load", duplicate_title: "Duplicate title", duplicate_description: "Duplicate description", sitemap_missing: "Sitemap problem", sitemap_invalid: "Sitemap invalid",
  robots_missing: "No robots.txt", manifest_broken: "Web app manifest can't be loaded", manifest_missing: "No web app manifest", robots_no_sitemap: "robots.txt lacks sitemap", site_description_short: "Site description", www_variant: "www / non-www", http_no_redirect: "http not redirected",
};

export function AuditPage({ site, themes, onOpen, onClose }: { site: Site; themes: Theme[]; onOpen: (id: string, focus?: Focus) => void; onClose: () => void }) {
  // The theme this site runs (or, failing that, any theme linked to it) is the one the issue belongs to.
  const themeFor = themes.find((t) => t.liveOn.some((x) => x.id === site.id)) ?? themes.find((t) => t.siteId === site.id);
  const EDITOR_PAGES = ["home", "posts", "post", "page", "tag", "author", "error"];
  // Addresses visitors asked for that don't exist (reported by the 404 page of a theme deployed from here).
  const [missing, setMissing] = useState<{ path: string; count: number; last: number; referrer: string; kind?: string; page?: string; source?: string }[]>([]); const [mmsg, setMmsg] = useState("");
  useEffect(() => { const load = () => api.get<typeof missing>(`/api/sites/${site.id}/missing`).then(setMissing).catch(() => {}); load(); /* rows whose address now answers are dropped, then the list is read again */ api.post<{ cleared: number }>(`/api/sites/${site.id}/missing/recheck`, {}).then((r) => { if (r.cleared) load(); }).catch(() => {}); }, [site.id]);
  const redirectMissing = async (path: string) => {
    if (!themeFor) return; const to = await promptDialog({ message: `Send visitors who ask for ${path} to which address? (for example /new-page/)`, confirmLabel: "Add redirect" }); if (!to) return;
    try {
      const v = await api.get<{ theme: { redirects: { from: string; to: string; permanent: boolean }[] } }>(`/api/themes/${themeFor.id}`);
      await api.post(`/api/themes/${themeFor.id}/commands`, { commands: [{ op: "setRedirects", redirects: [...(v.theme.redirects ?? []).filter((r) => r.from !== path), { from: path, to: to.trim(), permanent: true }] }] });
      setMmsg(`Redirect from ${path} added to “${themeFor.name}”. It goes live the next time you deploy.`);
    } catch (e) { setMmsg((e as Error).message); }
  };
  const [audit, setAudit] = useState<AView | null>(null); const [tab, setTab] = useState<"all" | "fix" | "improve">("all");
  const [sel, setSel] = useState<Set<string>>(new Set()); const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(""); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const poll = async (id: string) => { for (;;) { const v = await api.get<AView>(`/api/audits/${id}`); setAudit(v); if (v.status !== "running") return v; await new Promise((r) => setTimeout(r, 600)); } };
  useEffect(() => { void (async () => { try { const list = await api.get<AView[]>(`/api/sites/${site.id}/audits`); if (list[0]) await poll(list[0].id); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } })(); }, [site.id]);
  const run = async () => { setMsg(null); setBusy("run"); setSel(new Set()); setDrafts({}); try { const a = await api.post<AView>(`/api/sites/${site.id}/audit`); setAudit(a); await poll(a.id); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  // Fetch, then save the file from memory (like the other downloads), so a failure shows here instead of replacing the page with an error.
  const downloadReport = async (fmt: "md" | "json") => {
    if (!audit) return; setMsg(null);
    try {
      const res = await fetch(`/api/audits/${audit.id}/export?format=${fmt}`, { credentials: "same-origin", headers: { "x-gb-csrf": "1" } });
      if (!res.ok) { setMsg({ ok: false, text: (await res.json().catch(() => ({} as { error?: string }))).error ?? `The report could not be downloaded (${res.status})` }); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(await res.blob());
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `seo-fix-report.${fmt}`; document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const rep = audit?.report; const open = (rep?.issues ?? []).filter((i) => !i.resolved);
  const shown = (rep?.issues ?? []).filter((i) => tab === "all" || i.severity === tab);
  const isPostFix = (i: AIssue) => i.fixable === "post_alt" || i.fixable === "post_heading";
  const fixableOpen = open.filter((i) => i.fixable && !isPostFix(i));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const suggest = async () => {
    const ids = [...sel].filter((id) => !drafts[id]); if (!ids.length) return; setBusy("suggest"); setMsg(null);
    try {
      for (let k = 0; k < ids.length; k += 5) {
        const r = await api.post<{ suggestions: { issueId: string; value?: string; error?: string }[] }>(`/api/audits/${audit!.id}/suggest`, { issueIds: ids.slice(k, k + 5) });
        setDrafts((d) => ({ ...d, ...Object.fromEntries(r.suggestions.filter((x) => x.value).map((x) => [x.issueId, x.value!])) }));
        const bad = r.suggestions.find((x) => x.error); if (bad) setMsg({ ok: false, text: bad.error! });
      }
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };
  const ready = [...sel].filter((id) => drafts[id]?.trim() && drafts[id].length <= FIX_LIMIT[(open.find((i) => i.id === id)?.fixable ?? "title") as keyof typeof FIX_LIMIT]);
  const apply = async () => {
    setBusy("apply"); setMsg(null);
    try {
      const r = await api.post<{ results: { issueId: string; ok: boolean; error?: string }[] }>(`/api/audits/${audit!.id}/apply`, { fixes: ready.map((id) => ({ issueId: id, value: drafts[id] })) });
      const okIds = new Set(r.results.filter((x) => x.ok).map((x) => x.issueId)); const bad = r.results.filter((x) => !x.ok);
      setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((i) => (okIds.has(i.id) ? { ...i, resolved: true } : i)) } } : a);
      setSel((s) => new Set([...s].filter((id) => !okIds.has(id)))); setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !okIds.has(k))));
      setMsg(bad.length ? { ok: false, text: `${okIds.size} applied. ${bad.length} failed: ${[...new Set(bad.map((x) => x.error))].join(" · ")}` } : { ok: true, text: `Applied ${okIds.size} change(s) to Ghost.` });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  };
  const link = (u: string) => (/^https?:\/\//.test(u) ? u : "#");
  return (
    <section className="wspage" aria-label={`SEO audit for ${site.name}`}>
      <div><Button variant="ghost" onClick={onClose}>← Back to sites</Button></div>
      <h2>SEO audit — {site.name}</h2>
      <p className="muted small">Reads every public page of the site and lists what keeps it out of search. Nothing is changed until you apply fixes.</p>
      <div className="row wrap"><Button variant="primary" onClick={run} disabled={busy === "run" || audit?.status === "running"}>{audit?.status === "running" ? `Checking… ${audit.progress.done}/${audit.progress.total || "?"}` : audit ? "Run again" : "Run audit"}</Button>
        {rep && audit?.status === "done" && <><Button icon="download" onClick={() => void downloadReport("md")} disabled={!open.length} disabledReason="No open findings to export">Download fix report</Button>
          <Button variant="ghost" onClick={() => void downloadReport("json")} disabled={!open.length}>JSON</Button></>}
        {rep && <span className="muted small">{rep.summary.pages} pages checked · {new Date(audit!.created).toLocaleString()}</span>}</div>
      {audit?.status === "failed" && <p className="error">{audit.error}</p>}
      {rep && <>
        {rep.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
        <Tabs className="row wrap" label="Issues" value={tab} onChange={setTab} items={(["all", "fix", "improve"] as const).map((t) => ({ id: t, label: t === "all" ? `All (${open.length})` : t === "fix" ? `To fix (${open.filter((i) => i.severity === "fix").length})` : `To improve (${open.filter((i) => i.severity === "improve").length})` }))} />
        {!rep.issues.length && <p className="okmsg">No problems found. 🎉</p>}
        <div className="row wrap">
          <Button disabled={!fixableOpen.length} onClick={() => setSel(new Set(fixableOpen.map((i) => i.id)))}>Select all text fixes ({fixableOpen.length})</Button>
          <Button disabled={!sel.size || busy !== ""} onClick={suggest}>{busy === "suggest" ? "Drafting…" : `Draft ${sel.size || ""} suggestion${sel.size === 1 ? "" : "s"}`}</Button>
          <Button variant="primary" disabled={!ready.length || busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : `Apply ${ready.length} to Ghost`}</Button></div>
        {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
        <ul className="issues">{shown.map((i) => {
          const lim = i.fixable && !isPostFix(i) ? FIX_LIMIT[i.fixable as keyof typeof FIX_LIMIT] : 0; const d = drafts[i.id];
          return (
            <li key={i.id} className={"issue " + i.severity + (i.resolved ? " done" : "")}>
              <div className="ihead">
                {i.fixable && !isPostFix(i) && !i.resolved && <input type="checkbox" aria-label={`Select ${CODE_LABEL[i.code] ?? i.code}`} checked={sel.has(i.id)} onChange={() => toggle(i.id)} />}
                <span className={"sev " + i.severity}>{i.resolved ? "Fixed" : i.severity === "fix" ? "To fix" : "To improve"}</span>
                <b>{CODE_LABEL[i.code] ?? i.code}</b>
                {themeFor && !i.resolved && (i.code === "h1_missing" || i.code === "h1_multiple") && <Button variant="link" size="sm" onClick={async () => { try { const r = await api.post<{ notes: string[] }>(`/api/audits/${audit!.id}/heading-fix`, { issueId: i.id }); setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((x) => (x.id === i.id ? { ...x, resolved: true } : x)) } } : a); setMsg({ ok: true, text: `${r.notes.join("; ")}. It goes live the next time you deploy “${themeFor.name}”.` }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } }}>Fix in theme</Button>}
                {themeFor && !i.resolved && EDITOR_PAGES.includes(i.type) && <Button variant="link" size="sm" onClick={() => onOpen(themeFor.id, { page: i.type, find: ["placeholder_link", "img_alt_missing", "h1_multiple", "h1_missing"].includes(i.code) ? (i.code as Focus["find"]) : undefined })}>Show in editor</Button>}
                <a className="muted small" href={link(i.url)} target="_blank" rel="noopener noreferrer">{(() => { try { return new URL(i.url).pathname; } catch { return i.url; } })()}</a>
              </div>
              <p className="small">{i.message}</p>
              {i.detail && i.fixable && !isPostFix(i) && <p className="muted small">Now: “{i.detail}”</p>}
              {i.code === "placeholder_link" && !!i.items?.length && <ul className="small muted">{i.items.map((t) => <li key={t}>{t}</li>)}</ul>}
              {isPostFix(i) && !i.resolved && <PostFix auditId={audit!.id} issue={i} onDone={() => setAudit((a) => a && a.report ? { ...a, report: { ...a.report, issues: a.report.issues.map((x) => (x.id === i.id ? { ...x, resolved: true } : x)) } } : a)} />}
              {d !== undefined && !i.resolved && <label className="small">{i.fixable === "og_image" ? "Sharing image address" : i.fixable === "redirect" ? "Send visitors to (kept in your theme, live on the next deploy)" : "Suggested text"}{i.fixable === "og_image" && /^https?:\/\//.test(d) && <img className="ogprev" src={d} alt="" />}<input value={d} onChange={(e) => setDrafts({ ...drafts, [i.id]: e.target.value })} /><span className={d.length > lim ? "error" : "muted"}>{d.length}/{lim}</span></label>}
            </li>); })}
        </ul></>}
      {missing.length > 0 && <><h3>Pages and files visitors couldn't find</h3><p className="muted small">Reported by your theme's 404 page, and by pages whose pictures or files are missing. Most-requested first.</p>
        <ul className="missing">{missing.slice(0, 15).map((m) => <li key={m.path}><code>{m.path}</code><span className="muted small">{m.count}× {m.kind === "asset" ? `· missing picture or file${m.page ? ` used on ${m.page}` : ""}${m.source === "other" ? " · not a file of your theme (Ghost, code injection or a plugin adds it)" : ""}` : m.referrer ? `· from ${m.referrer}` : ""}</span>
          {themeFor && <Button variant="link" size="sm" onClick={() => redirectMissing(m.path)}>Redirect…</Button>}
          <Button variant="link" size="sm" onClick={async () => { await api.del(`/api/sites/${site.id}/missing?path=${encodeURIComponent(m.path)}`); setMissing((l) => l.filter((x) => x.path !== m.path)); }}>Dismiss</Button></li>)}</ul>
        {mmsg && <p className="small" role="status">{mmsg}</p>}</>}
    </section>
  );
}

/** Fix a post's own content in Ghost: image descriptions (AI can draft them) or heading levels. Nothing is written until Apply. */
function PostFix({ auditId, issue, onDone }: { auditId: string; issue: AIssue; onDone: () => void }) {
  const [plan, setPlan] = useState<{ kind: "alt"; images: string[] } | { kind: "heading"; changes: { text: string; from: string; to: string }[] } | null>(null);
  const [alts, setAlts] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(""); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const call = async <T,>(what: string, fn: () => Promise<T>): Promise<T | undefined> => { setBusy(what); setMsg(null); try { return await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); } };
  const base = `/api/audits/${auditId}/post-fix`;
  const review = async () => { const r = await call("plan", () => api.post<any>(`${base}/plan`, { issueId: issue.id })); if (r) setPlan(r); };
  const describe = async () => {
    if (plan?.kind !== "alt") return; const r = await call("describe", () => api.post<{ suggestions: { src: string; value?: string; error?: string }[] }>(`${base}/suggest-alt`, { issueId: issue.id, srcs: plan.images.slice(0, 10) })); if (!r) return;
    setAlts((a) => ({ ...a, ...Object.fromEntries(r.suggestions.filter((x) => x.value).map((x) => [x.src, x.value!])) })); const bad = r.suggestions.find((x) => x.error); if (bad) setMsg({ ok: false, text: bad.error! });
  };
  const ready = plan?.kind === "alt" ? plan.images.filter((u) => alts[u]?.trim()) : [];
  const apply = async () => { const r = await call("apply", () => api.post<{ changed: number }>(`${base}/apply`, issue.fixable === "post_alt" ? { issueId: issue.id, alts: ready.map((src) => ({ src, alt: alts[src] })) } : { issueId: issue.id })); if (r) { setMsg({ ok: true, text: `Updated ${r.changed} item(s) in the post.` }); onDone(); } };
  return (
    <div className="postfix">
      {!plan && <Button variant="link" size="sm" disabled={busy !== ""} onClick={review}>{busy === "plan" ? "Reading the post…" : issue.fixable === "post_alt" ? "Describe these pictures…" : "Review heading fix…"}</Button>}
      {plan?.kind === "heading" && <><ul className="small">{plan.changes.map((c, k) => <li key={k}>{c.from} → {c.to}: “{c.text}”</li>)}</ul><Button variant="primary" size="sm" disabled={busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : "Apply to post in Ghost"}</Button></>}
      {plan?.kind === "alt" && <>
        <ul className="small">{plan.images.map((u) => <li key={u}><code title={u}>{u.split("/").pop()}</code><input aria-label={`Description for ${u.split("/").pop()}`} value={alts[u] ?? ""} maxLength={250} placeholder="Describe the picture" onChange={(e) => setAlts({ ...alts, [u]: e.target.value })} /></li>)}</ul>
        <div className="row"><Button disabled={busy !== ""} onClick={describe}>{busy === "describe" ? "Looking…" : "Describe with AI"}</Button><Button variant="primary" disabled={!ready.length || busy !== ""} onClick={apply}>{busy === "apply" ? "Applying…" : `Apply ${ready.length} to post in Ghost`}</Button></div></>}
      {msg && <p className={msg.ok ? "okmsg small" : "error small"} role="status">{msg.text}</p>}
    </div>);
}
