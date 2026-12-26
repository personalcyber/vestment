import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../ui/index.ts";
import { useLayer } from "../ui/layers.ts";

/** Registers an open group popover as an overlay: Escape closes it and focus returns to the button that opened it. */
function PopLayer({ el, close }: { el: () => HTMLElement | null; close: () => void }) {
  useLayer(el, close, { trap: false, closeOnTab: true });
  return null;
}

/** One ribbon group: its controls with a caption underneath. When `collapsed` it is a single "Name ▾" button and the
 *  controls (which stay mounted, so handlers and tests keep working) show in a popover while it is open. */
export function RibbonGroup({ id, label, collapsed, children }: { id: string; label: string; collapsed: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const showing = collapsed && open;
  useEffect(() => { if (!collapsed) setOpen(false); }, [collapsed]);
  useEffect(() => {
    if (!showing) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [showing]);
  return (
    <div ref={root} className={`ribbon-group${collapsed ? " is-collapsed" : ""}`} data-group={id} role="group" aria-label={label}>
      {collapsed && <Button size="sm" iconEnd="chevron-down" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>{label}</Button>}
      <div className={`ribbon-body${showing ? " is-open" : ""}`}>{children}</div>
      {!collapsed && <span className="ribbon-cap" aria-hidden="true">{label}</span>}
      {showing && <PopLayer el={() => root.current} close={() => setOpen(false)} />}
    </div>
  );
}

const PHONE = "(max-width: 700px)";
function usePhone() {
  const [m, setM] = useState(() => typeof matchMedia === "function" && matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = matchMedia(PHONE); const on = () => setM(mq.matches);
    mq.addEventListener("change", on); on();
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

/** Collapses groups, in `order` (first id collapses first), until the ribbon fits on one row. Measured after every
 *  render and re-measured from scratch whenever the ribbon's width changes, so groups come back when there is room. */
export function useRibbonFit(order: string[]) {
  const [el, ref] = useState<HTMLDivElement | null>(null); // the ribbon may mount after the first render (the editor shows a loader first)
  const [n, setN] = useState(0);
  const phone = usePhone();
  useLayoutEffect(() => {
    if (phone) return; // on a phone every group is a menu button (the bar wraps them), nothing to measure
    if (el && el.scrollWidth > el.clientWidth + 1 && n < order.length) setN(n + 1);
  });
  useEffect(() => {
    if (!el) return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; setN(0); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ref, collapsed: new Set(order.slice(0, phone ? order.length : n)) };
}
