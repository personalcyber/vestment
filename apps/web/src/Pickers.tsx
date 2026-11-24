import { useState } from "react";
import { Button } from "./ui/index.ts";
import { formatClock, isIsoDate, monthValue, parseClock, parseMonth } from "./dateTime.ts";

/** A calendar or clock picker for a date or time setting. `time-text` and `date-text` settings hold what visitors read, so text that isn't a plain time or date (a range, "March 2026") stays editable as text until a picker is chosen. */
export function PickerInput({ label, format, value, allowEmpty, onCommit }: { label: string; format: "date" | "time" | "time-text" | "date-text"; value: string; allowEmpty?: boolean; onCommit: (v: string) => void }) {
  const [asText, setAsText] = useState(false); const [draft, setDraft] = useState(value); const text = format === "time-text" || format === "date-text";
  const isDate = format === "date" || format === "date-text";
  const pickerValue = isDate ? (isIsoDate(value) ? value : "") : format === "time" ? value : (parseClock(value) ?? "");
  const unreadable = text && value !== "" && pickerValue === "" && !asText; // existing free text the picker can't show
  const commit = (raw: string) => { if (raw === "") { if (allowEmpty) onCommit(""); return; } onCommit(format === "time-text" ? formatClock(raw) : raw); };
  const clear = allowEmpty && value !== "" ? <Button variant="link" type="button" onClick={() => { setAsText(false); onCommit(""); }}>Clear</Button> : null;
  if (unreadable) return <label>{label}<span className="pick"><input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onCommit(draft); }} />
    <Button variant="link" type="button" onClick={() => setAsText(true)}>{isDate ? "Pick a date" : "Pick a time"}</Button></span></label>;
  return <label>{label}<span className="pick"><input type={isDate ? "date" : "time"} value={pickerValue} step={isDate ? undefined : 60} onChange={(e) => commit(e.target.value)} />{clear}</span></label>;
}

/** One month picker for a start month stored as a year and a month number. */
export function MonthPicker({ label, year, month, onChange }: { label: string; year: number; month: number; onChange: (patch: { year: number; month: number }) => void }) {
  return <label>{label}<span className="pick"><input type="month" value={monthValue(year, month)} onChange={(e) => { const p = parseMonth(e.target.value); if (p) onChange(p); }} /></span></label>;
}
