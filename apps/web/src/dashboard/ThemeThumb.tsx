import { useEffect } from "react";
import { drawThumb, thumbBusy } from "./thumbCapture.ts";

export type ThumbTheme = { id: string; name: string; updated: number; thumb?: boolean; thumbV?: number | null; thumbFresh?: boolean };

const tried = new Set<string>(); // theme versions this page has already tried to draw: a refusal must not turn into a loop

/**
 * A theme's dashboard picture. The stored PNG is shown whenever there is one, even an old one while a new one is being made, so a card never flips
 * back to a live render. The live preview only stands in when there is no picture yet.
 *
 * Drawing: `serverDraws` false = this server has no Chromium, so the browser draws the current version once (first waiting for any upload the editor
 * still has in progress, so two pictures of one version are never uploaded); true = the server redraws and the list is asked again a few times;
 * null = not known yet. `onChanged` asks the dashboard to reload its theme list.
 */
export function ThemeThumb({ t, cls, serverDraws, onChanged }: { t: ThumbTheme; cls: string; serverDraws: boolean | null; onChanged: () => void }) {
  const stale = !t.thumbFresh;
  useEffect(() => {
    if (!stale || serverDraws !== false) return;
    const key = `${t.id}:${t.updated}`; let live = true;
    void (async () => {
      const editor = thumbBusy(t.id);
      if (editor) { // the editor is storing one: wait, then look again before drawing anything
        await editor.catch(() => {}); if (!live) return;
        const now = await fetch("/api/themes", { credentials: "same-origin" }).then((r) => r.json()).catch(() => []) as ThumbTheme[];
        if (now.find((x) => x.id === t.id)?.thumbFresh) { onChanged(); return; }
        if (!live) return;
      }
      if (tried.has(key)) return; tried.add(key);
      if (await drawThumb(t.id, t.updated, "dashboard") && live) onChanged();
    })();
    return () => { live = false; };
  }, [t.id, t.updated, stale, serverDraws]); // eslint-disable-line react-hooks/exhaustive-deps -- onChanged only reloads the list
  useEffect(() => { // the server draws pictures itself, a few seconds after a change: ask again a few times
    if (!stale || serverDraws !== true) return; let n = 0;
    const h = window.setInterval(() => { if (++n > 5) window.clearInterval(h); else onChanged(); }, 6000);
    return () => window.clearInterval(h);
  }, [t.id, t.updated, stale, serverDraws]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className={cls} aria-hidden="true">{t.thumb && t.thumbV
    ? <img className="thumbimg" alt="" loading="lazy" decoding="async" src={`/api/themes/${t.id}/thumb.png?v=${t.thumbV}`} />
    : <iframe title={`${t.name} thumbnail`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/themes/${t.id}/preview/home?thumb=1&v=${t.updated}`} />}</span>;
}
