import { useEffect, useRef } from "react";
import { drawThumb, serverDrawsThumbs, trackThumb } from "../dashboard/thumbCapture.ts";

const WAIT_MS = 4000; // after the last edit

/**
 * The only place a dashboard picture is drawn when the server has no Chromium (the dashboard just shows what is stored). A few seconds after the last edit,
 * and once after opening a theme whose picture is missing or older than the theme, the home page is drawn in a hidden frame (not the visible preview,
 * which may show another page, a phone width or selection outlines) and uploaded. Does nothing when the server has a Chromium (it redraws after every
 * edit itself) or when this person can't edit. A pending refresh still runs when the editor is closed.
 */
export function useThumbRefresh(themeId: string, updated: number | undefined, thumbFresh: boolean | undefined, enabled: boolean) {
  const seen = useRef<number | undefined>(undefined); const pending = useRef<{ id: string; v: number } | null>(null); const timer = useRef<number | undefined>(undefined);
  const run = () => {
    const p = pending.current; pending.current = null; window.clearTimeout(timer.current); if (!p) return;
    void trackThumb(serverDrawsThumbs().then((server) => (server ? false : drawThumb(p.id, p.v, "editor"))));
  };
  const queue = (v: number) => { pending.current = { id: themeId, v }; window.clearTimeout(timer.current); timer.current = window.setTimeout(run, WAIT_MS); };
  useEffect(() => {
    if (updated === undefined || !enabled) return;
    const first = seen.current === undefined; seen.current = updated;
    if (first && thumbFresh !== false) return; // opened, and the picture is current (or unknown): nothing to do
    queue(updated); // an edit, or opened with a missing or old picture
  }, [themeId, updated, enabled]); // eslint-disable-line react-hooks/exhaustive-deps -- thumbFresh is only read when the editor opens
  useEffect(() => () => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- leaving the editor flushes a pending refresh
}
