import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button.tsx";

/** A full-height panel inside the editor (not a modal): sticky header with "Back to editing" and ✕, one scroll area, Escape closes it.
 *  Focus moves to the heading on open and returns to where it was on close. Escape is left to any dialog or menu stacked above. */
export function ToolPanel({ label, intro, onClose, children, className = "" }: { label: string; intro?: ReactNode; onClose: () => void; children: ReactNode; className?: string }) {
  const head = useRef<HTMLHeadingElement>(null); const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null; head.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".modal,[role=menu],[role=listbox]")) return;
      const t = e.target as HTMLElement | null; if (t?.matches?.("input,textarea,select") && (t as HTMLInputElement).value) return;
      closeRef.current();
    };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); if (was?.isConnected) was.focus(); };
  }, []);
  return <section className={`toolpanel ${className}`.trim()} role="region" aria-label={label}>
    <header className="tp-head">
      <Button size="sm" onClick={onClose}>← Back to editing</Button>
      <h2 ref={head} tabIndex={-1}>{label}</h2>
      <span className="sp" />
      <Button size="sm" onClick={onClose} aria-label={`Close ${label}`}>✕</Button>
    </header>
    {intro && <div className="tp-intro">{intro}</div>}
    <div className="tp-body">{children}</div>
  </section>;
}
