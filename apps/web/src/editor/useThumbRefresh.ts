import { useEffect, useRef } from "react";
import { drawThumb, serverDrawsThumbs, trackThumb } from "../dashboard/thumbCapture.ts";

const WAIT_MS = 4000; // after the last edit

/**
 * Keeps the dashboard picture of a theme current while it is edited: a few seconds after the last edit the home page is drawn in a hidden frame
 * (not the visible preview, which may show another page, a phone width or selection outlines) and uploaded. Does nothing when the server has a Chromium
 * (it redraws after every edit itself) or when this person can't edit. A pending refresh still runs when the editor is closed, and is registered as
 * "in progress" so the dashboard waits for it instead of drawing a second picture of the same version.
 */
export function useThumbRefresh(themeId: string, updated: number | undefined, enabled: boolean) {
  const seen = useRef<number | undefined>(undefined); const pending = useRef<{ id: string; v: number } | null>(null); const timer = useRef<number | undefined>(undefined);
  const run = () => {
    const p = pending.current; pending.current = null; window.clearTimeout(timer.current); if (!p) return;
    void trackThumb(p.id, serverDrawsThumbs().then((server) => (server ? false : drawThumb(p.id, p.v, "editor"))));
  };
  useEffect(() => {
    if (updated === undefined) return;
    const first = seen.current === undefined; seen.current = updated;
    if (first || !enabled) return; // opening the editor changes nothing: the dashboard handles a missing picture
    pending.current = { id: themeId, v: updated }; window.clearTimeout(timer.current); timer.current = window.setTimeout(run, WAIT_MS);
  }, [themeId, updated, enabled]);
  useEffect(() => () => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- leaving the editor flushes a pending refresh
}
