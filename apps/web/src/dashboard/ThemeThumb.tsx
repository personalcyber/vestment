export type ThumbTheme = { id: string; name: string; updated: number; thumb?: boolean; thumbV?: number | null };

/**
 * A theme's dashboard picture: the stored PNG whenever there is one (even an old one: it is drawn by the theme editor, see editor/useThumbRefresh.ts),
 * otherwise the live preview. The dashboard never draws or uploads a picture itself, so there is only one writer.
 */
export function ThemeThumb({ t, cls }: { t: ThumbTheme; cls: string }) {
  return <span className={cls} aria-hidden="true">{t.thumb && t.thumbV
    ? <img className="thumbimg" alt="" loading="lazy" decoding="async" src={`/api/themes/${t.id}/thumb.png?v=${t.thumbV}`} />
    : <iframe title={`${t.name} thumbnail`} tabIndex={-1} loading="lazy" sandbox="allow-same-origin" src={`/api/themes/${t.id}/preview/home?thumb=1&v=${t.updated}`} />}</span>;
}
