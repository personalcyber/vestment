import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem<T extends string> { id: T; label: ReactNode; title?: string; icon?: ReactNode }
const CLASS = { underline: "tabs", segmented: "seg", pills: "ptabs" } as const;

/** Tab strip with real `role=tab` semantics: one tab stop, arrow keys / Home / End move between tabs and select them.
 *  The panel is the caller's: give it `role="tabpanel"`. Variants keep the editor's existing looks (`.tabs`, `.seg`, `.ptabs`). */
export function Tabs<T extends string>({ items, value, onChange, label, variant = "underline", className = "" }: { items: readonly TabItem<T>[]; value: T; onChange: (id: T) => void; label?: string; variant?: keyof typeof CLASS; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => { const n = (i + items.length) % items.length; onChange(items[n].id); refs.current[n]?.focus(); };
  const onKey = (e: KeyboardEvent, i: number) => {
    const rtl = getComputedStyle(e.currentTarget as Element).direction === "rtl";
    const next = rtl ? "ArrowLeft" : "ArrowRight", prev = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === next) go(i + 1); else if (e.key === prev) go(i - 1); else if (e.key === "Home") go(0); else if (e.key === "End") go(items.length - 1); else return;
    e.preventDefault();
  };
  return <div className={`${CLASS[variant]} ${className}`.trim()} role="tablist" aria-label={label}>
    {items.map((t, i) => <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1} className={value === t.id ? "on" : ""} title={t.title} onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}>
      {variant === "segmented" ? <span className="seg-t">{t.label}</span> : variant === "pills" ? <>{t.icon}<span>{t.label}</span></> : t.label}
    </button>)}
  </div>;
}
