

const svg16 = (d: React.ReactNode) => <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const GLYPH = {
  left: svg16(<path d="M2 3h12M2 6.5h8M2 10h12M2 13.5h8" />), center: svg16(<path d="M2 3h12M4 6.5h8M2 10h12M4 13.5h8" />), right: svg16(<path d="M2 3h12M6 6.5h8M2 10h12M6 13.5h8" />),
  vtop: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 5h6" strokeWidth="2.2" /></>), vmid: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 8h6" strokeWidth="2.2" /></>), vbot: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M5 11h6" strokeWidth="2.2" /></>),
  imgTop: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="3.5" y="3.5" width="9" height="4.5" fill="currentColor" stroke="none" opacity=".45" /><path d="M4 11h8" /></>), imgLeft: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="3.5" y="3.5" width="4.5" height="9" fill="currentColor" stroke="none" opacity=".45" /><path d="M10 6h2.5M10 9h2.5" /></>),
  imgRight: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><rect x="8" y="3.5" width="4.5" height="9" fill="currentColor" stroke="none" opacity=".45" /><path d="M3.8 6h2.5M3.8 9h2.5" /></>), cover: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" fill="currentColor" opacity=".3" /><path d="M5 10h6M5 12.2h4" /></>),
  wNarrow: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="5.5" y="5" width="5" height="6" rx="1" /></>), wNormal: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="4" y="5" width="8" height="6" rx="1" /></>), wWide: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="2.8" y="5" width="10.4" height="6" rx="1" /></>), wFull: svg16(<><path d="M1.5 3v10M14.5 3v10" /><rect x="1.5" y="5" width="13" height="6" /></>),
  contained: svg16(<><rect x="1.5" y="2.5" width="13" height="11" rx="1" opacity=".5" /><rect x="4" y="5" width="8" height="6" rx="1.5" fill="currentColor" opacity=".4" /></>),
};
/** Icons for the left panel: pages, section kinds and row actions. */
export const LI = {
  home: svg16(<path d="M2.5 7.5 8 3l5.5 4.5v6h-11zM6.5 13.5v-4h3v4" />), posts: svg16(<path d="M3 3h10M3 6.5h10M3 10h6M3 13h4" />),
  post: svg16(<><rect x="3" y="2" width="10" height="12" rx="1.5" /><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" /></>), page: svg16(<path d="M4 2h5l3 3v9H4zM9 2v3h3" />),
  tag: svg16(<><path d="M2.5 8.5 8 3h5v5l-5.5 5.5z" /><circle cx="10.5" cy="5.5" r=".8" /></>), author: svg16(<><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5c.5-3 2.5-4 5-4s4.5 1 5 4" /></>),
  error: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.5M8 11h.01" /></>), tpl: svg16(<><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M2.5 6h11M6 6v7.5" /></>),
  header: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M2.5 6h11" /></>), footer: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M2.5 10h11" /></>),
  section: svg16(<><rect x="2.5" y="3.5" width="11" height="9" rx="1.5" /><path d="M5 7h6M5 9.5h4" /></>), media: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><circle cx="6" cy="6.5" r="1" /><path d="m3 12 3.5-3 2.5 2 2-1.5 2.5 2.5" /></>),
  grid: svg16(<><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" /></>),
  price: svg16(<path d="M8 2.5v11M10.5 5H7a1.8 1.8 0 0 0 0 3.5h2A1.8 1.8 0 0 1 9 12H5.5" />), event: svg16(<><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></>),
  spark: svg16(<path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4zM12.5 11.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" />),
  form: svg16(<><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M5 6h6M5 8.5h6" /><rect x="5" y="10.3" width="3.5" height="1.6" rx=".6" /></>), words: svg16(<path d="M2 12.5 5.5 3.5l3.5 9M3.3 9.5h4.4M10 8.5c.5-.7 1.3-1 2.2-1 1.2 0 1.8.7 1.8 1.7v3.3M14 10.8c-2.3 0-3.5.5-3.5 1.4 0 .8.7 1.2 1.6 1.2 1.2 0 1.9-.8 1.9-2.6" />),
  menu: svg16(<><path d="M2.5 4h11M2.5 8h7M2.5 12h11" /><path d="m11 6.5 2.5 1.5L11 9.5z" /></>), gear: svg16(<><circle cx="8" cy="8" r="2" /><path d="M8 1.8v1.9M8 12.3v1.9M1.8 8h1.9M12.3 8h1.9M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M12.4 3.6l-1.3 1.3M4.9 11.1l-1.3 1.3" /></>),
  panelL: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M6 3v10" /></>), panelR: svg16(<><rect x="2.5" y="3" width="11" height="10" rx="1.5" /><path d="M10 3v10" /></>),
  clock: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.2l2 1.3" /></>), check: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="m5.5 8.2 1.8 1.8 3.4-3.6" /></>),
  phone: svg16(<><rect x="4.5" y="1.8" width="7" height="12.4" rx="1.6" /><path d="M7 12h2" /></>), dl: svg16(<path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13h10" />), help: svg16(<><circle cx="8" cy="8" r="5.5" /><path d="M6.4 6.3a1.7 1.7 0 1 1 2.5 1.5c-.6.4-.9.8-.9 1.4M8 11.2h.01" /></>),
  up: svg16(<path d="M8 13V3M4 7l4-4 4 4" />), down: svg16(<path d="M8 3v10M4 9l4 4 4-4" />), dup: svg16(<><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /></>),
  del: svg16(<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />), plus: svg16(<path d="M8 3v10M3 8h10" />),
  palette: svg16(<path d="M8 2.5a5.5 5.5 0 1 0 0 11c1 0 1.2-.8.7-1.5-.5-.8 0-1.8 1-1.8h1.8A2.5 2.5 0 0 0 14 7.7 5.5 5.5 0 0 0 8 2.5z" />),
};
export const T = (icon: React.ReactNode, label: string) => <>{icon}<span className="lbl">{label}</span></>;
export const CAT_ICON: Record<string, React.ReactNode> = { Media: LI.media, Features: LI.grid, Blog: LI.posts, Post: LI.post, Pricing: LI.price, Commerce: LI.price, Events: LI.event, Portfolio: LI.media };
export const PAGE_ICON: Record<string, React.ReactNode> = { home: LI.home, posts: LI.posts, post: LI.post, page: LI.page, tag: LI.tag, author: LI.author, error: LI.error };
export const SIZE_TXT: Record<string, string> = { small: "S", normal: "M", medium: "M", large: "L", full: "F", auto: "A", xl: "XL", compact: "S", relaxed: "L", roomy: "L" };
/** A picture for one option of a setting, where there is a common one (alignment, picture position, width…). */
export function optGlyph(key: string, opt: string | number): React.ReactNode | undefined {
  const o = String(opt); const k = key;
  if (/^(align|textAlign|menuAlign|contentAlign)$/.test(k)) return o === "left" || o === "start" ? GLYPH.left : o === "center" ? GLYPH.center : o === "right" || o === "end" ? GLYPH.right : undefined;
  if (/^(valign|colAlign)$/.test(k)) return o === "top" ? GLYPH.vtop : o === "middle" || o === "center" ? GLYPH.vmid : o === "bottom" ? GLYPH.vbot : undefined;
  if (/^(imageSide|cardImage|layout|imagePosition)$/.test(k)) return o === "left" || o === "image-left" ? GLYPH.imgLeft : o === "right" || o === "image-right" ? GLYPH.imgRight : o === "top" || o === "stacked" || o === "image-top" ? GLYPH.imgTop : o === "cover" || o === "background" ? GLYPH.cover : undefined;
  if (k === "width" || k === "contentWidth") return o === "narrow" ? GLYPH.wNarrow : o === "normal" || o === "contained" ? GLYPH.wNormal : o === "wide" ? GLYPH.wWide : o === "full" ? GLYPH.wFull : undefined;
  if (k === "frame") return o === "full" ? GLYPH.wFull : o === "contained" ? GLYPH.contained : undefined;
  if (/^titleLevel$|^eyebrowLevel$/.test(k)) return <span className="seg-t">H{o}</span>;
  return undefined;
}
export const TAB_ICON: Record<string, React.ReactNode> = {
  Content: svg16(<path d="M2.5 13.5l.7-3L11 2.7a1.4 1.4 0 012 2L5.5 12.5l-3 1zM9.5 4.2l2.3 2.3" />), Style: svg16(<><circle cx="8" cy="8" r="6" /><path d="M8 2v12" /><path d="M8 5h3M8 8h4M8 11h3" opacity=".6" /></>),
  Layout: svg16(<><rect x="2" y="2" width="12" height="12" rx="1.5" /><path d="M2 6h12M7 6v8" /></>), Motion: svg16(<path d="M8 1.8l1.3 3.6 3.6 1.3-3.6 1.3L8 11.6 6.7 8 3.1 6.7l3.6-1.3zM12.5 11l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />),
  Advanced: svg16(<><circle cx="8" cy="8" r="2.2" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" /></>),
};
