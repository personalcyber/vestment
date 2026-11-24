import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useLayer } from "./layers.ts";

/** A menu list: `role=menu` with arrow-key, Home and End navigation, Escape and Tab to close, and focus on the first item when it opens.
 *  Items are any elements with `role="menuitem"`; ones that are not buttons also run on Enter and Space. */
export function MenuList({ onClose, className, style, label, children }: { onClose: () => void; className?: string; style?: CSSProperties; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useLayer(() => ref.current, onClose, { trap: false, closeOnTab: true });
  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled]):not([aria-disabled="true"])') ?? [])];
  useEffect(() => { items()[0]?.focus(); }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const list = items(); if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length].focus(); };
    if (e.key === "ArrowDown") go(i + 1); else if (e.key === "ArrowUp") go(i < 0 ? list.length - 1 : i - 1);
    else if (e.key === "Home") go(0); else if (e.key === "End") go(list.length - 1);
    else if ((e.key === "Enter" || e.key === " ") && i >= 0 && list[i].tagName !== "BUTTON") { e.preventDefault(); list[i].click(); }
  };
  return <ul ref={ref} role="menu" aria-label={label} className={className} style={style} /* ui-dynamic: the caller places the menu */ onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>{children}</ul>;
}
