import { useEffect, useState } from "react";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";
import { Modal } from "./Modal.tsx";

/** Replacements for the browser's built-in confirm and prompt dialogs: `await confirmDialog(...)` / `await promptDialog(...)`.
 *  Mount <DialogHost /> once (main.tsx). Requests queue, so two in a row show one after the other. */
export interface ConfirmOptions { message: string; title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }
export interface PromptOptions { message: string; defaultValue?: string; confirmLabel?: string; placeholder?: string }
type Ask = ({ kind: "confirm" } & ConfirmOptions & { resolve: (v: boolean) => void }) | ({ kind: "prompt" } & PromptOptions & { resolve: (v: string | null) => void });

let queue: Ask[] = [];
const subs = new Set<() => void>();
const push = (a: Ask) => { queue = [...queue, a]; subs.forEach((f) => f()); };
const shift = () => { queue = queue.slice(1); subs.forEach((f) => f()); };

export const confirmDialog = (o: string | ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => push({ kind: "confirm", ...(typeof o === "string" ? { message: o } : o), resolve }));
export const promptDialog = (o: string | PromptOptions, defaultValue?: string): Promise<string | null> =>
  new Promise((resolve) => push({ kind: "prompt", ...(typeof o === "string" ? { message: o, defaultValue } : o), resolve }));

export function DialogHost() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const a = queue[0]; if (!a) return null;
  return a.kind === "confirm" ? <ConfirmView key={queue.length + a.message} a={a} /> : <PromptView key={queue.length + a.message} a={a} />;
}

function ConfirmView({ a }: { a: Extract<Ask, { kind: "confirm" }> }) {
  const done = (v: boolean) => { a.resolve(v); shift(); };
  return <Modal size="sm" alert label={a.title ?? "Confirm"} onClose={() => done(false)} className="ui-ask">
    <div data-ui-ask="confirm">
      {a.title && <h2>{a.title}</h2>}
      <p className="ui-ask__msg">{a.message}</p>
      <div className="row">
        <Button variant={a.danger ? "danger" : "primary"} data-ui-ok onClick={() => done(true)} autoFocus={!a.danger}>{a.confirmLabel ?? "Continue"}</Button>
        <Button data-ui-cancel onClick={() => done(false)} autoFocus={a.danger}>{a.cancelLabel ?? "Cancel"}</Button>
      </div>
    </div>
  </Modal>;
}

function PromptView({ a }: { a: Extract<Ask, { kind: "prompt" }> }) {
  const [v, setV] = useState(a.defaultValue ?? "");
  const done = (r: string | null) => { a.resolve(r); shift(); };
  return <Modal size="sm" label={a.message} onClose={() => done(null)} className="ui-ask">
    <form data-ui-ask="prompt" onSubmit={(e) => { e.preventDefault(); done(v); }}>
      <Field label={a.message}>{(p) => <input {...p} value={v} placeholder={a.placeholder} onChange={(e) => setV(e.target.value)} autoFocus onFocus={(e) => e.target.select()} />}</Field>
      <div className="row">
        <Button type="submit" variant="primary" data-ui-ok>{a.confirmLabel ?? "Save"}</Button>
        <Button data-ui-cancel onClick={() => done(null)}>Cancel</Button>
      </div>
    </form>
  </Modal>;
}
