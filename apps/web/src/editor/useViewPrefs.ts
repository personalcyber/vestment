import { useEffect, useRef, useState } from "react";
import { DESKTOP_W, cleanZoom, fitFor, readPref, readSet, writePref, writeSet } from "./viewPrefs.ts";

export type Panels = { left: boolean; right: boolean };
const store = () => localStorage;

/**
 * How the editor is laid out for this browser: which side panels show, the editor size, the preview device and colour scheme, which section
 * groups are folded, and the width and scale of the preview pane. Panels, size and folded groups are remembered per browser.
 * `loaded` says the preview pane is on screen, so its width can be measured.
 */
export function useViewPrefs(loaded: boolean) {
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [scheme, setScheme] = useState<"auto" | "light" | "dark">("auto");
  const [panels, setPanelsRaw] = useState<Panels>(() => readPref(store(), "gb-panels", { left: true, right: true }));
  const setPanels = (v: Panels) => { setPanelsRaw(v); writePref(store(), "gb-panels", v); };
  const [uiZoom, setUiZoomRaw] = useState<number>(() => cleanZoom(readPref<number>(store(), "gb-ui-zoom", 100)));
  const setUiZoom = (z: number) => { setUiZoomRaw(z); writePref(store(), "gb-ui-zoom", z); };
  const [closedGroups, setClosedGroupsRaw] = useState<Set<string>>(() => readSet(store(), "gb-closed-groups"));
  const setClosedGroups = (v: Set<string> | ((p: Set<string>) => Set<string>)) => setClosedGroupsRaw((p) => { const n = typeof v === "function" ? v(p) : v; writeSet(store(), "gb-closed-groups", n); return n; });

  const paneRef = useRef<HTMLElement>(null); const [paneW, setPaneW] = useState(0);
  useEffect(() => { const el = paneRef.current; if (!el) return; const ro = new ResizeObserver(() => setPaneW(el.clientWidth)); ro.observe(el); setPaneW(el.clientWidth); return () => ro.disconnect(); }, [loaded]);
  const fit = fitFor(device, paneW);
  // Read by event handlers that outlive a render (the preview's right-click menu position).
  const fitRef = useRef(1); const zoomRef = useRef(1); fitRef.current = fit; zoomRef.current = uiZoom / 100;

  return { device, setDevice, scheme, setScheme, panels, setPanels, uiZoom, setUiZoom, closedGroups, setClosedGroups, paneRef, fit, fitRef, zoomRef, DESKTOP_W };
}
