import { useState } from "react";
import { BRIEF_AREAS, type Brief, type BriefArea } from "../api.ts";
import { Button, Field } from "../ui/index.ts";

const REQUIRED: BriefArea[] = ["purpose", "content", "voice", "look", "realContent"];
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** The theme brief (FR-AI-06): what the assistant understood about the site. Shown while it interviews and after, so a person can read it, correct it by hand and approve it. */
export function BriefCard({ brief, onSave }: { brief: Brief; onSave: (b: Brief) => Promise<void> }) {
  const [open, setOpen] = useState(brief.status === "interviewing");
  const [draft, setDraft] = useState<Brief | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const b = draft ?? brief;
  const edit = (area: BriefArea, value: string) => setDraft({ ...b, areas: { ...b.areas, [area]: value.trim() ? { value, confidence: 1, source: "asked" } : undefined } });
  const save = async (next: Brief) => { setBusy(true); setErr(""); try { await onSave(next); setDraft(null); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const missing = REQUIRED.filter((a) => !b.areas[a]);
  return (
    <section className="briefcard" aria-label="Theme brief">
      <header>
        <b>Brief</b>
        <span className="muted small">{b.status === "approved" ? (b.skipped ? "Approved, built from assumptions" : "Approved") : `Interviewing, ${pct(b.confidence)} sure`}</span>
        <Button size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show"}</Button>
      </header>
      {open && <div className="briefbody">
        {BRIEF_AREAS.map(([area, label]) => (
          <Field key={area} label={`${label}${b.areas[area] ? ` (${pct(b.areas[area]!.confidence)}, ${b.areas[area]!.source})` : ""}`}>
            {(p) => <textarea {...p} rows={2} value={b.areas[area]?.value ?? ""} onChange={(e) => edit(area, e.target.value)} />}
          </Field>))}
        {b.direction && <Field label="Proposed direction">{(p) => <textarea {...p} rows={3} value={b.direction} onChange={(e) => setDraft({ ...b, direction: e.target.value })} />}</Field>}
        {b.assumptions.length > 0 && <div><b className="small">Assumptions</b><ul className="small">{b.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="row">
          {draft && <Button disabled={busy} onClick={() => void save(draft)}>Save changes</Button>}
          {b.status === "interviewing" && <Button variant="primary" disabled={busy || missing.length > 0} title={missing.length ? `Still missing: ${missing.join(", ")}` : undefined} onClick={() => void save({ ...b, status: "approved" })}>Approve brief</Button>}
          {b.status === "interviewing" && <Button disabled={busy} onClick={() => void save({ ...b, status: "approved", skipped: true, assumptions: [...b.assumptions, ...missing.map((a) => `No answer for ${a}: the assistant chose.`)] })}>Skip questions</Button>}
        </div>
      </div>}
    </section>
  );
}
