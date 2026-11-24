import { useRef, useState, type ReactNode } from "react";
import { useLayer } from "./layers.ts";

const SIZE = { sm: "narrow", md: "wide", lg: "gallery", auto: "" } as const;

/** The one editor dialog. Keeps the markup the editor has always used (`.modal` overlay, `.card` panel) so existing styles and scripts keep working,
 *  and adds what was missing: Escape, a focus trap, focus restore, `aria-modal`, and stacking above other layers.
 *  Without `onClose` the dialog cannot be dismissed (used for must-answer prompts). */
export function Modal({ label, onClose, size = "md", className = "", alert = false, children }: { label: string; onClose?: () => void; size?: keyof typeof SIZE; className?: string; alert?: boolean; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const { depth } = useLayer(() => card.current, onClose);
  const [downOnBackdrop, setDown] = useState(false);
  return <div className="modal" data-depth={depth} onMouseDown={(e) => setDown(e.target === e.currentTarget)} onClick={(e) => { if (downOnBackdrop && e.target === e.currentTarget) onClose?.(); }}>
    <div ref={card} className={`card ${SIZE[size]} ${className}`.trim()} role={alert ? "alertdialog" : "dialog"} aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()}>{children}</div>
  </div>;
}
