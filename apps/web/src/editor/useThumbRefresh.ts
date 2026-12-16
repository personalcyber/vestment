import { useEffect, useRef } from "react";
import { captureThumb, queueCapture, serverDrawsThumbs, uploadThumb } from "../dashboard/thumbCapture.ts";

const WAIT_MS = 4000; // after the last edit
const SETTLE_MS = 900; // after the hidden page has loaded: fonts and pictures

/** Draw the home page into a PNG in a hidden frame and store it for this version of the theme. */
function refresh(themeId: string, version: number): Promise<void> {
  return new Promise((done) => {
    const f = document.createElement("iframe"); f.className = "thumb-frame"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.setAttribute("sandbox", "allow-same-origin"); f.title = "Thumbnail";
    const end = () => { f.remove(); done(); };
    f.onload = () => { window.setTimeout(() => { void queueCapture(async () => { const b = await captureThumb(f); if (b && b.size >= 500) await uploadThumb(themeId, version, b); }).catch(() => { /* the dashboard redraws it next time */ }).finally(end); }, SETTLE_MS); };
    f.onerror = end; f.src = `/api/themes/${themeId}/preview/home?thumb=1&v=${version}`; document.body.append(f);
  });
}

/**
 * Keeps the dashboard picture of a theme current while it is edited: a few seconds after the last edit the home page is drawn in a hidden frame
 * (not the visible preview, which may show another page, a phone width or selection outlines) and uploaded. Does nothing when the server has a Chromium
 * (it redraws after every edit itself) or when this person can't edit. A pending refresh still runs when the editor is closed.
 */
export function useThumbRefresh(themeId: string, updated: number | undefined, enabled: boolean) {
  const seen = useRef<number | undefined>(undefined); const pending = useRef<{ id: string; v: number } | null>(null); const timer = useRef<number | undefined>(undefined);
  const run = () => { const p = pending.current; pending.current = null; window.clearTimeout(timer.current); if (!p) return; void serverDrawsThumbs().then((server) => { if (!server) return refresh(p.id, p.v); }); };
  useEffect(() => {
    if (updated === undefined) return;
    const first = seen.current === undefined; seen.current = updated;
    if (first || !enabled) return; // opening the editor changes nothing: the dashboard handles a missing picture
    pending.current = { id: themeId, v: updated }; window.clearTimeout(timer.current); timer.current = window.setTimeout(run, WAIT_MS);
  }, [themeId, updated, enabled]);
  useEffect(() => () => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- leaving the editor flushes a pending refresh
}
