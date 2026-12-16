import { useEffect, useRef, useState } from "react";
import { captureThumb, queueCapture } from "./thumbCapture.ts";

export type ThumbTheme = { id: string; name: string; updated: number; thumb?: boolean; thumbFresh?: boolean };

/**
 * A theme's dashboard picture: the stored PNG when there is a current one. Otherwise the live preview, which is drawn into a PNG
 * once it has loaded and sent to the server, so next time the dashboard shows the image. `serverDraws` = the server has a Chromium and will
 * redraw old pictures itself (an old picture is then shown meanwhile); without it the editor does the drawing.
 */
export function ThemeThumb({ t, cls, serverDraws }: { t: ThumbTheme; cls: string; serverDraws: boolean }) {
  const [saved, setSaved] = useState<number | null>(null); // the `updated` value of a picture this tab stored
  const frame = useRef<HTMLIFrameElement>(null);
  const hasImage = saved === t.updated || (t.thumb && (t.thumbFresh || serverDraws));
  const capture = serverDraws ? false : !hasImage;
  useEffect(() => { setSaved((s) => (s === t.updated ? s : null)); }, [t.updated]);
  const onLoad = () => {
    if (!capture) return; const f = frame.current; const v = t.updated; if (!f) return;
    window.setTimeout(() => { // let fonts and pictures settle
      void queueCapture(async () => {
        const blob = await captureThumb(f); if (!blob || blob.size < 500) return;
        const r = await fetch(`/api/themes/${t.id}/thumb.png?v=${v}`, { method: "PUT", credentials: "same-origin", headers: { "x-gb-csrf": "1", "content-type": "image/png" }, body: blob });
        if (r.ok) setSaved(v);
      }).catch(() => { /* the live preview stays: nothing is lost */ });
    }, 900);
  };
  return <span className={cls} aria-hidden="true">{hasImage
    ? <img className="thumbimg" alt="" loading="lazy" decoding="async" src={`/api/themes/${t.id}/thumb.png?v=${saved ?? t.updated}`} />
    : <iframe ref={frame} onLoad={onLoad} title={`${t.name} thumbnail`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/themes/${t.id}/preview/home?thumb=1&v=${t.updated}`} />}</span>;
}
