import { useId, type ReactNode } from "react";

export interface ControlProps { id: string; "aria-describedby"?: string; "aria-invalid"?: true; "aria-required"?: true }

/** Label, hint and inline error around one control. Pass the control as a function so it receives the ids that tie it to them:
 *  `<Field label="Name" error={err}>{(p) => <input {...p} value={v} onChange={…} />}</Field>` */
export function Field({ label, hint, error, required, children }: { label: string; hint?: string; error?: string; required?: boolean; children: (p: ControlProps) => ReactNode }) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return <div className="ui-field">
    <label htmlFor={id} className="ui-field__label">{label}{required && <span className="ui-field__req" aria-hidden="true"> *</span>}</label>
    {children({ id, "aria-describedby": described, "aria-invalid": error ? true : undefined, "aria-required": required ? true : undefined })}
    {hint && <p id={`${id}-hint`} className="ui-field__hint">{hint}</p>}
    {error && <p id={`${id}-err`} className="ui-field__error" role="alert">{error}</p>}
  </div>;
}
