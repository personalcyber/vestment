/**
 * Draws a loaded preview iframe (a theme's home page) into a small PNG, in the browser, for installs whose server has no Chromium.
 * The page's stylesheets, fonts and pictures are fetched from this origin and inlined, the page is serialised into an SVG
 * foreignObject and painted onto a canvas. Pictures from other sites can't be read from here (no CORS) and are left out.
 */
const W = 1200, H = 760, OUT_W = 640;

const toData = async (url: string): Promise<string | null> => {
  try {
    const r = await fetch(url, { credentials: "same-origin" }); if (!r.ok) return null;
    const blob = await r.blob(); if (blob.size > 2_000_000) return null;
    return await new Promise<string | null>((res) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = () => res(null); f.readAsDataURL(blob); });
  } catch { return null; }
};
const sameOrigin = (u: string, base: string) => { try { return new URL(u, base).origin === location.origin; } catch { return false; } };
/** Replace every url(...) in a stylesheet with an inline copy; addresses that can't be read become empty. */
async function inlineCss(css: string, base: string): Promise<string> {
  const re = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/g; let out = ""; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    out += css.slice(last, m.index); last = m.index + m[0].length; const u = m[2].trim();
    if (u.startsWith("data:") || u.startsWith("#")) { out += m[0]; continue; }
    const abs = new URL(u, base).href; const d = sameOrigin(abs, base) ? await toData(abs) : null; out += d ? `url(${d})` : "url()";
  }
  return out + css.slice(last);
}

export async function captureThumb(iframe: HTMLIFrameElement): Promise<Blob | null> {
  const doc = iframe.contentDocument; const win = iframe.contentWindow; if (!doc?.documentElement || !win) return null;
  const base = win.location.href; const clone = doc.documentElement.cloneNode(true) as HTMLElement;
  for (const l of Array.from(clone.querySelectorAll('link[rel="stylesheet"]'))) {
    const href = new URL(l.getAttribute("href") ?? "", base).href; let css = "";
    if (sameOrigin(href, base)) { try { css = await (await fetch(href, { credentials: "same-origin" })).text(); } catch { /* left empty */ } }
    const st = doc.createElement("style"); st.textContent = await inlineCss(css, href); l.replaceWith(st);
  }
  for (const s of Array.from(clone.querySelectorAll("style"))) s.textContent = await inlineCss(s.textContent ?? "", base);
  for (const im of Array.from(clone.querySelectorAll("img"))) {
    const src = im.getAttribute("src"); im.removeAttribute("srcset"); im.removeAttribute("loading");
    if (!src || src.startsWith("data:")) continue;
    const abs = new URL(src, base).href; const d = sameOrigin(abs, base) ? await toData(abs) : null; if (d) im.setAttribute("src", d); else im.removeAttribute("src");
  }
  for (const el of Array.from(clone.querySelectorAll("[style*='url']"))) el.setAttribute("style", await inlineCss(el.getAttribute("style") ?? "", base));
  clone.querySelectorAll("script,iframe,video,audio,source,link,object,embed").forEach((n) => n.remove());
  // In a normal page the body colour spreads to the whole canvas, behind pictures at z-index:-1 (a page background picture). Inside an SVG it stays a box that
  // paints over them, so the page picture would vanish: give the colour to <html> (a stacking context of its own) and make <body> transparent.
  const pageBg = (() => { const cs = (e: Element) => win.getComputedStyle(e).backgroundColor; const b = cs(doc.body); return b !== "rgba(0, 0, 0, 0)" && b !== "transparent" ? b : cs(doc.documentElement); })();
  const fix = doc.createElement("style"); fix.textContent = `html{background-color:${pageBg};isolation:isolate}body{background-color:transparent!important}`; (clone.querySelector("head") ?? clone).append(fix);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const c = document.createElement("canvas"); c.width = OUT_W; c.height = Math.round((OUT_W * H) / W);
  const g = c.getContext("2d"); if (!g) return null; g.drawImage(img, 0, 0, c.width, c.height);
  return await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
}

/** One capture at a time, so a dashboard full of themes doesn't freeze the tab. */
let chain: Promise<unknown> = Promise.resolve();
export const queueCapture = <T,>(job: () => Promise<T>): Promise<T> => { const p = chain.then(job, job); chain = p.catch(() => {}); return p; };

export type ThumbSource = "editor";
/** Store a captured picture for the theme version it shows. "stored" = kept as the picture of that version, "kept" = the server already had one for it (the first one stays), false = refused. */
export async function uploadThumb(themeId: string, version: number, blob: Blob, source: ThumbSource): Promise<"stored" | "kept" | false> {
  try {
    const r = await fetch(`/api/themes/${themeId}/thumb.png?v=${version}&source=${source}`, { method: "PUT", credentials: "same-origin", headers: { "x-gb-csrf": "1", "content-type": "image/png" }, body: blob });
    if (!r.ok) { console.warn(`Thumbnail upload for theme ${themeId} was refused (${r.status})`); return false; }
    return (await r.json().catch(() => ({}))).kept ? "kept" : "stored";
  } catch (e) { console.warn("Thumbnail upload failed", e); return false; }
}

/** The theme editor's picture uploads still in progress. The dashboard only waits for them to reload its list (it never draws or uploads itself). */
const inflight = new Set<Promise<unknown>>();
export const trackThumb = <T,>(work: Promise<T>): Promise<T> => { const p = work.finally(() => inflight.delete(p)); inflight.add(p); return p; };
export const thumbWork = (): Promise<unknown> | undefined => (inflight.size ? Promise.allSettled([...inflight]) : undefined);

const SETTLE_MS = 900; // after a page has loaded: fonts and pictures
/** Draw the home page of a theme in a hidden frame and store it for this version. Only the theme editor does this: the dashboard just shows what is stored. */
export function drawThumb(themeId: string, version: number, source: ThumbSource): Promise<boolean> {
  return new Promise((done) => {
    const f = document.createElement("iframe"); f.className = "thumb-frame"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.setAttribute("sandbox", "allow-same-origin"); f.title = "Thumbnail";
    const end = (ok: boolean) => { f.remove(); done(ok); };
    f.onload = () => { window.setTimeout(() => { void queueCapture(async () => { const b = await captureThumb(f); return b && b.size >= 500 ? await uploadThumb(themeId, version, b, source) : false; }).then((r) => end(r !== false), () => end(false)); }, SETTLE_MS); };
    f.onerror = () => end(false); f.src = `/api/themes/${themeId}/preview/home?thumb=1&v=${version}`; document.body.append(f);
  });
}

let serverDraws: Promise<boolean> | undefined;
/** Can the server draw theme pictures itself (a Chromium is installed)? Asked once per page load. */
export const serverDrawsThumbs = (): Promise<boolean> => (serverDraws ??= fetch("/api/capabilities", { credentials: "same-origin" }).then((r) => r.json()).then((j) => !!j?.screenshots?.ok).catch(() => false));
