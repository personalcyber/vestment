import { type ThemeView, type Brief, api } from "../api.ts";
import { BriefCard } from "./BriefCard.tsx";
import { Button, useLayer } from "../ui/index.ts";
import { useState, useRef, useEffect } from "react";

type Proposal = { id: string; patch: Record<string, any> };
type ChatTurn = { role: "user" | "assistant"; content: string; images?: string[]; steps?: { tool: string; ok: boolean; summary: string }[]; proposals?: Proposal[]; error?: boolean };
const FIELD_NAMES: Record<string, string> = { title: "Site title", description: "Description", accent_color: "Accent colour", twitter: "X handle", facebook: "Facebook page", announcement: "Announcement bar" };
const showVal = (k: string, v: any) => (k === "announcement" ? (v?.text ? `“${v.text}” (${(v.visibility ?? ["visitors"]).join(", ")}, ${v.background ?? "accent"})` : "turned off") : String(v) || "(empty)");
const IDEAS = ["Make the design warmer and friendlier", "Add an FAQ with five questions about a newsletter", "Rewrite the home page hero for a bakery", "Add a pricing section with three plans"];
export function AssistantPanel({ themeId, brief, onTheme, onClose }: { themeId: string; brief?: Brief; onTheme: (v: ThemeView) => void; onClose: () => void }) {
  const [turns, setTurns] = useState<ChatTurn[]>([]); const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null); const panel = useRef<HTMLElement>(null);
  useLayer(() => panel.current, onClose, { trap: false }); // docked: Escape closes it, Tab is free
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);
  const [pstate, setPstate] = useState<Record<string, { s: "applied" | "dismissed" | "error"; msg?: string }>>({});
  const decide = async (p: Proposal, what: "apply" | "dismiss") => {
    try { await api.post(`/api/themes/${themeId}/ai/proposals/${p.id}/${what}`); setPstate((x) => ({ ...x, [p.id]: { s: what === "apply" ? "applied" : "dismissed" } })); }
    catch (e) { setPstate((x) => ({ ...x, [p.id]: { s: "error", msg: (e as Error).message } })); }
  };
  const [pics, setPics] = useState<string[]>([]); const [picErr, setPicErr] = useState("");
  const addPics = (files: FileList | File[] | null) => {
    if (!files) return; setPicErr("");
    for (const f of [...files]) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setPicErr("Attach a PNG, JPEG, WebP or GIF picture."); continue; }
      if (f.size > 4 * 1024 * 1024) { setPicErr("A picture is too large (4 MB max)."); continue; }
      const r = new FileReader(); r.onload = () => setPics((p) => (p.length >= 3 ? (setPicErr("At most 3 pictures."), p) : [...p, String(r.result)])); r.readAsDataURL(f);
    }
  };
  const send = async (msg: string) => {
    const m = msg.trim(); if (!m || busy) return; const sending = pics;
    const next: ChatTurn[] = [...turns, { role: "user", content: m, images: sending }]; setTurns(next); setText(""); setPics([]); setBusy(true);
    try {
      const r = await api.post<ThemeView & { reply: string; steps: ChatTurn["steps"]; proposals?: Proposal[] }>(`/api/themes/${themeId}/ai/chat`, { messages: next.filter((t) => !t.error).slice(-20).map((t, i, a) => ({ role: t.role, content: t.content, ...(i === a.length - 1 && t.images?.length ? { images: t.images } : {}) })) });
      setTurns([...next, { role: "assistant", content: r.reply, steps: r.steps, proposals: r.proposals }]); onTheme(r);
    } catch (e) { setTurns([...next, { role: "assistant", content: (e as Error).message, error: true }]); }
    setBusy(false);
  };
  return (
    <aside ref={panel} className="assistant" aria-label="AI assistant">
      <header><b>✨ Assistant</b><Button onClick={onClose} aria-label="Close assistant">✕</Button></header>
      {brief && <BriefCard brief={brief} onSave={async (b) => { onTheme(await api.post<ThemeView>(`/api/themes/${themeId}/commands`, { commands: [{ op: "setBrief", brief: b }] })); }} />}
      <div className="msgs" role="log" aria-live="polite">
        {!turns.length && <div className="muted small"><p>Describe a change and I'll edit this theme. Every change is one undo step (Ctrl+Z).</p>{IDEAS.map((i) => <button key={i} className="idea" onClick={() => send(i)}>{i}</button>)}</div>}
        {turns.map((t, i) => (
          <div key={i} className={"turn " + (t.role === "assistant" ? "bot" : t.role) + (t.error ? " err" : "")}>
            {t.images && t.images.length > 0 && <div className="chatpics">{t.images.map((u, k) => <img key={k} src={u} alt="Attached" />)}</div>}
            <p>{t.content}</p>
            {t.proposals?.map((p) => { const st = pstate[p.id]; return (
              <div key={p.id} className="proposal" role="group" aria-label="Suggested change to your live site">
                <b>Suggested change to your live site</b>
                <ul>{Object.entries(p.patch).map(([k, v]) => <li key={k}><span className="muted">{FIELD_NAMES[k] ?? k}:</span> {showVal(k, v)}</li>)}</ul>
                {!st && <div className="row"><Button variant="primary" onClick={() => void decide(p, "apply")}>Apply to site</Button><Button onClick={() => void decide(p, "dismiss")}>Dismiss</Button></div>}
                {st?.s === "applied" && <p className="small">✓ Applied to your Ghost site.</p>}
                {st?.s === "dismissed" && <p className="small muted">Dismissed. Nothing was changed.</p>}
                {st?.s === "error" && <p className="err small" role="alert">{st.msg}</p>}
              </div>); })}
            {t.steps && t.steps.length > 0 && <details className="small muted"><summary>{t.steps.filter((x) => x.ok).length}/{t.steps.length} steps</summary><ul>{t.steps.map((x, k) => <li key={k}>{x.ok ? "✓" : "✗"} {x.tool}{x.ok ? "" : ` — ${x.summary}`}</li>)}</ul></details>}
          </div>))}
        {busy && <div className="turn bot muted">Working…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        {pics.length > 0 && <div className="chatpics pending">{pics.map((u, k) => <span key={k}><img src={u} alt={`Attachment ${k + 1}`} /><Button type="button" aria-label={`Remove attachment ${k + 1}`} onClick={() => setPics(pics.filter((_, j) => j !== k))}>✕</Button></span>)}</div>}
        {picErr && <p className="err small" role="alert">{picErr}</p>}
        <label className="attach" title="Attach a picture (a menu, price list or screenshot)">📎<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden disabled={busy || pics.length >= 3} onChange={(e) => { addPics(e.target.files); e.target.value = ""; }} /></label>
        <textarea rows={2} placeholder="What should I change? (you can paste a picture)" aria-label="Message" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); addPics(f); } }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
        <Button variant="primary" type="submit" disabled={busy || !text.trim()}>Send</Button>
      </form>
    </aside>
  );
}
