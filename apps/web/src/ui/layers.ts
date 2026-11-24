import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

/** The stack of open overlays. Only the top layer reacts to Escape and Tab; layers above others get a higher z-index
 *  (see `[data-depth]` in styles.css), and focus returns to whatever opened a layer when it closes (docs/DESIGN-STANDARD.md). */
interface Entry { id: symbol; close?: () => void; el: () => HTMLElement | null; opener: HTMLElement | null }
let stack: Entry[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);

function onKey(e: KeyboardEvent) {
  const top = stack[stack.length - 1]; if (!top || e.defaultPrevented) return;
  if (e.key === "Escape") { if (top.close) { e.preventDefault(); e.stopPropagation(); top.close(); } return; }
  if (e.key !== "Tab") return;
  const root = top.el(); if (!root) return;
  const f = focusables(root);
  if (!f.length) { e.preventDefault(); root.focus(); return; }
  const i = f.indexOf(document.activeElement as HTMLElement);
  if (!root.contains(document.activeElement)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
  else if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
}

/** Registers the calling component as an overlay while mounted. `el` returns its container (for the focus trap). Returns its depth in the stack. */
export function useLayer(el: () => HTMLElement | null, close?: () => void): { depth: number } {
  const id = useRef(Symbol("layer")).current;
  const latest = useRef({ el, close }); latest.current = { el, close };
  // Captured during the first render, before React focuses any autoFocus control inside the new layer.
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);
  if (openerRef.current === undefined) openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  useLayoutEffect(() => {
    const opener = openerRef.current ?? null;
    const entry: Entry = { id, opener, el: () => latest.current.el(), get close() { return latest.current.close; } } as Entry;
    if (!stack.length) document.addEventListener("keydown", onKey);
    stack = [...stack, entry]; emit();
    const root = entry.el();
    if (root && !root.contains(document.activeElement)) root.focus();
    return () => {
      stack = stack.filter((x) => x.id !== id); emit();
      if (!stack.length) document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [id]);
  const depth = useSyncExternalStore(subscribe, () => stack.findIndex((x) => x.id === id));
  return { depth: Math.max(depth, 0) };
}

/** Test hook: how many overlays are open. */
export const openLayers = () => stack.length;
