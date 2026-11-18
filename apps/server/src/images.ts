import sharp from "sharp";
import { imageInfo } from "@ghost-editor/core";

export interface ImageProviders {
  unsplashApi: string; pexelsApi: string; logoSearchApi: string; logoImgBase: string;
  /** Hostnames we are willing to download pictures from (checked on every redirect hop). */
  allowedHosts: string[];
}
export const DEFAULT_PROVIDERS: ImageProviders = {
  unsplashApi: "https://api.unsplash.com", pexelsApi: "https://api.pexels.com", logoSearchApi: "https://api.logo.dev", logoImgBase: "https://img.logo.dev",
  allowedHosts: ["images.unsplash.com", "plus.unsplash.com", "images.pexels.com", "img.logo.dev"],
};

export interface Photo {
  id: string; provider: "unsplash" | "pexels"; thumb: string; full: string; width: number; height: number; alt: string;
  author: string; authorUrl: string; sourceUrl: string; color?: string; downloadLocation?: string;
}
export interface PhotoQuery { q: string; page: number; perPage: number; orientation?: "landscape" | "portrait" | "square"; color?: string }
export class ProviderError extends Error { constructor(public provider: string, message: string, public status?: number) { super(message); } }

/** Our colour names, mapped to what each provider accepts. A colour a provider can't filter on skips that provider (never returns unfiltered results as if filtered). */
export const COLORS = ["black_and_white", "black", "white", "yellow", "orange", "red", "pink", "purple", "blue", "teal", "green", "brown", "gray"] as const;
const UNSPLASH_COLOR: Record<string, string | undefined> = { black_and_white: "black_and_white", black: "black", white: "white", yellow: "yellow", orange: "orange", red: "red", pink: "magenta", purple: "purple", blue: "blue", teal: "teal", green: "green" };
const PEXELS_COLOR: Record<string, string | undefined> = { black_and_white: "gray", gray: "gray", black: "black", white: "white", yellow: "yellow", orange: "orange", red: "red", pink: "pink", purple: "violet", blue: "blue", teal: "turquoise", green: "green", brown: "brown" };

const UA = "GhostEditor/0.1";
async function getJson(provider: string, url: string, headers: Record<string, string>): Promise<any> {
  let res: Response;
  try { res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(10_000), redirect: "error" }); }
  catch { throw new ProviderError(provider, `Could not reach ${provider}.`); }
  if (res.status === 401 || res.status === 403) throw new ProviderError(provider, `${provider} rejected the API key (${res.status}). Check it in Integrations.`, res.status);
  if (res.status === 429) throw new ProviderError(provider, `${provider} rate limit reached. Try again later.`, 429);
  if (!res.ok) throw new ProviderError(provider, `${provider} answered ${res.status}.`, res.status);
  try { return await res.json(); } catch { throw new ProviderError(provider, `${provider} sent an unreadable response.`); }
}
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const httpUrl = (v: unknown) => { const s = str(v, 2000); return /^https?:\/\//i.test(s) ? s : ""; };
const withUtm = (u: string) => (u ? u + (u.includes("?") ? "&" : "?") + "utm_source=ghost_editor&utm_medium=referral" : "");

export async function searchUnsplash(cfg: ImageProviders, key: string, q: PhotoQuery): Promise<Photo[]> {
  const p = new URLSearchParams({ query: q.q, page: String(q.page), per_page: String(q.perPage) });
  if (q.orientation) p.set("orientation", q.orientation === "square" ? "squarish" : q.orientation);
  if (q.color) p.set("color", UNSPLASH_COLOR[q.color]!);
  const j = await getJson("Unsplash", `${cfg.unsplashApi}/search/photos?${p}`, { Authorization: `Client-ID ${key}` });
  return (Array.isArray(j?.results) ? j.results : []).map((r: any): Photo => ({
    id: str(r.id, 64), provider: "unsplash", thumb: httpUrl(r.urls?.small), full: httpUrl(r.urls?.regular), width: num(r.width), height: num(r.height),
    alt: str(r.alt_description || r.description, 200), author: str(r.user?.name, 100), authorUrl: withUtm(httpUrl(r.user?.links?.html)), sourceUrl: withUtm(httpUrl(r.links?.html)),
    color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : undefined, downloadLocation: httpUrl(r.links?.download_location) || undefined,
  })).filter((x: Photo) => x.id && x.thumb && x.full);
}
export async function searchPexels(cfg: ImageProviders, key: string, q: PhotoQuery): Promise<Photo[]> {
  const p = new URLSearchParams({ query: q.q, page: String(q.page), per_page: String(q.perPage) });
  if (q.orientation) p.set("orientation", q.orientation);
  if (q.color) p.set("color", PEXELS_COLOR[q.color]!);
  const j = await getJson("Pexels", `${cfg.pexelsApi}/v1/search?${p}`, { Authorization: key });
  return (Array.isArray(j?.photos) ? j.photos : []).map((r: any): Photo => ({
    id: str(String(r.id), 64), provider: "pexels", thumb: httpUrl(r.src?.medium), full: httpUrl(r.src?.large2x || r.src?.large), width: num(r.width), height: num(r.height),
    alt: str(r.alt, 200), author: str(r.photographer, 100), authorUrl: httpUrl(r.photographer_url), sourceUrl: httpUrl(r.url),
    color: /^#[0-9a-f]{6}$/i.test(r.avg_color) ? r.avg_color : undefined,
  })).filter((x: Photo) => x.id && x.thumb && x.full);
}
export const supportsColor = (provider: "unsplash" | "pexels", color?: string) => !color || !!(provider === "unsplash" ? UNSPLASH_COLOR : PEXELS_COLOR)[color];

export interface LogoHit { name: string; domain: string }
export const isDomain = (d: string) => d.length <= 253 && /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(d);
export async function searchLogos(cfg: ImageProviders, secret: string, q: string): Promise<LogoHit[]> {
  const j = await getJson("Logo.dev", `${cfg.logoSearchApi}/search?q=${encodeURIComponent(q)}`, { Authorization: `Bearer ${secret}` });
  return (Array.isArray(j) ? j : []).map((r: any) => ({ name: str(r.name, 100), domain: str(r.domain, 253).toLowerCase() })).filter((x: LogoHit) => x.name && isDomain(x.domain)).slice(0, 24);
}
export function logoUrl(cfg: ImageProviders, domain: string, token: string, o: { greyscale?: boolean; dark?: boolean; size?: number } = {}) {
  const p = new URLSearchParams({ token, size: String(Math.min(Math.max(o.size ?? 256, 16), 800)), format: "png" });
  if (o.greyscale) p.set("greyscale", "true"); if (o.dark) p.set("theme", "dark");
  return `${cfg.logoImgBase}/${domain}?${p}`;
}

const MAX_IMAGE = 10 * 1024 * 1024;
export class DownloadError extends Error { constructor(message: string, public status = 400) { super(message); } }
/**
 * Download a picture safely: every hop (including redirects) must be on the allow-list, the body is size-capped while streaming,
 * and the result must really be a supported image (checked by bytes, never by headers or file name).
 */
export async function downloadImage(url: string, allow: (u: URL) => boolean, maxBytes = MAX_IMAGE): Promise<Uint8Array> {
  let cur = url;
  for (let hop = 0; hop < 4; hop++) {
    let u: URL; try { u = new URL(cur); } catch { throw new DownloadError("Invalid image URL"); }
    if (!/^https?:$/.test(u.protocol) || !allow(u)) throw new DownloadError("That image host is not allowed");
    let res: Response;
    try { res = await fetch(u.href, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": UA, Accept: "image/*" } }); }
    catch { throw new DownloadError("Could not download the image", 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { cur = new URL(res.headers.get("location")!, u).href; continue; }
    if (!res.ok) throw new DownloadError(`The image host answered ${res.status}`, 502);
    if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new DownloadError("Image too large (10 MB max)", 413);
    const reader = res.body?.getReader(); if (!reader) throw new DownloadError("Empty image", 502);
    const chunks: Uint8Array[] = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > maxBytes) { await reader.cancel(); throw new DownloadError("Image too large (10 MB max)", 413); } chunks.push(value); }
    const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
    if (!imageInfo(out)) throw new DownloadError("That file is not a supported image (png, jpeg, gif, webp)", 415);
    return out;
  }
  throw new DownloadError("Too many redirects", 502);
}

/** Tidy model output into usable alt text: no quotes/labels/"image of", one line, at most 125 characters (cut at a word boundary). */
export function cleanAlt(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim().replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").replace(/^(alt text|alt)\s*:\s*/i, "").replace(/^(an?\s+|the\s+)?(image|picture|photo|photograph|screenshot)\s+(of|showing|shows)\s+/i, "").trim();
  if (s) s = s[0].toUpperCase() + s.slice(1);
  if (s.length > 125) { s = s.slice(0, 126); s = s.slice(0, Math.max(s.lastIndexOf(" "), 80)).replace(/[\s,;:–-]+$/, ""); }
  return s;
}

/** Longest side kept for a web page: more than a full-width hero needs, a fraction of a camera original. */
export const WEB_MAX_SIDE = 2000;
export type Optimized = { bytes: Uint8Array; before: number; after: number; changed: boolean; resized: boolean };

/**
 * Shrink an image for the web: apply the camera's rotation, fit inside 2000×2000 (never enlarging), drop metadata and recompress
 * (JPEG q82 with mozjpeg, PNG and WebP at their best settings). Animated GIFs and anything small enough are left alone, and the
 * result is only used when it is meaningfully smaller or had to be resized. Never throws: an image sharp cannot read comes back unchanged.
 */
export async function optimizeImage(buf: Uint8Array): Promise<Optimized> {
  const same: Optimized = { bytes: buf, before: buf.length, after: buf.length, changed: false, resized: false };
  const info = imageInfo(buf); if (!info || info.kind === "gif") return same;
  try {
    const meta = await sharp(buf, { failOn: "none", limitInputPixels: 120_000_000 }).metadata();
    const resized = Math.max(meta.width ?? 0, meta.height ?? 0) > WEB_MAX_SIDE;
    if (!resized && buf.length < 60 * 1024) return same; // already small
    let pipe = sharp(buf, { failOn: "none", limitInputPixels: 120_000_000 }).rotate();
    if (resized) pipe = pipe.resize({ width: WEB_MAX_SIDE, height: WEB_MAX_SIDE, fit: "inside", withoutEnlargement: true });
    pipe = info.kind === "jpg" ? pipe.jpeg({ quality: 82, mozjpeg: true }) : info.kind === "webp" ? pipe.webp({ quality: 82, effort: 5 }) : pipe.png({ compressionLevel: 9, effort: 7 });
    const out = new Uint8Array(await pipe.toBuffer());
    if (!resized && out.length > buf.length * 0.95) return same; // not worth swapping
    return { bytes: out, before: buf.length, after: out.length, changed: true, resized };
  } catch { return same; }
}
