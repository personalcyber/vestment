/** Pure parts of the editor's view preferences (no React), so they can be tested on their own. */
export type KeyValueStore = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The editor sizes the toolbar offers (percent). */
export const ZOOMS = [100, 90, 80, 70];
export const cleanZoom = (z: unknown): number => (typeof z === "number" && ZOOMS.includes(z) ? z : 100);

/** A saved JSON value, or the fallback when it is missing, unreadable, or storage is blocked. */
export function readPref<V>(store: KeyValueStore, key: string, fallback: V): V {
  try { const v = store.getItem(key); return v === null ? fallback : (JSON.parse(v) as V); } catch { return fallback; }
}
/** Save a JSON value; when storage is unavailable the choice simply lasts until the page reloads. */
export function writePref(store: KeyValueStore, key: string, value: unknown): void {
  try { store.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
export const readSet = (store: KeyValueStore, key: string): Set<string> => { const v = readPref<unknown>(store, key, []); return new Set(Array.isArray(v) ? v.map(String) : []); };
export const writeSet = (store: KeyValueStore, key: string, set: Set<string>): void => writePref(store, key, [...set]);

/** The width the desktop design is laid out at before it is scaled down to fit a narrow preview pane. */
export const DESKTOP_W = 1280;
/** Scale for the preview: a desktop page in a pane narrower than 1280 px is shrunk to fit (never enlarged); the phone preview is never scaled. */
export function fitFor(device: "desktop" | "phone", paneW: number): number {
  const avail = Math.max(0, paneW - 32);
  return device === "desktop" && avail > 0 && avail < DESKTOP_W ? avail / DESKTOP_W : 1;
}

/** Height of a typical desktop browser window. A scaled preview is as tall as the pane divided by the scale, which can be well over this; `vh` sections would then be taller than on a real screen. */
export const DESKTOP_VIEWPORT_H = 800;
/** CSS height for the scaled desktop preview: fills the pane, but never taller than a real window, so full-screen (`100vh`) sections match the live site. */
export const scaledFrameHeight = (fit: number): string => `min(${100 / fit}%, ${DESKTOP_VIEWPORT_H}px)`;
