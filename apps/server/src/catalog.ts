import { unzipSync, strFromU8 } from "fflate";
import type { Files } from "@ghost-editor/core";

/** Ghost's official free themes. Only these repo names can be imported (no arbitrary URLs: SSRF-safe). */
export const CATALOG = [
  { repo: "Source", title: "Source", blurb: "Ghost's default modern theme" },
  { repo: "Casper", title: "Casper", blurb: "The classic Ghost theme" },
  { repo: "Edition", title: "Edition", blurb: "Newsletter-style publishing" },
  { repo: "Headline", title: "Headline", blurb: "Bold, news-focused layout" },
  { repo: "Solo", title: "Solo", blurb: "Personal blog / portfolio" },
  { repo: "Taste", title: "Taste", blurb: "Food and recipe publications" },
] as const;
export const catalogRepos: readonly string[] = CATALOG.map((c) => c.repo);

const MAX_DOWNLOAD = 25 * 1024 * 1024;
const MAX_UNPACKED = 60 * 1024 * 1024;
const MAX_FILES = 3000;
const SKIP = /^(\.git|\.github|node_modules|\.vscode|\.idea)(\/|$)|(^|\/)\.DS_Store$|(^|\/)\.(gitignore|gitattributes|editorconfig|npmignore)$/;

export class CatalogError extends Error {}

/** Download with a hard size cap; the base URL is configurable for mirrors and tests. */
export async function downloadRepoZip(repo: string, base = process.env.GHOSTBUILDER_CATALOG_BASE ?? "https://codeload.github.com/TryGhost", fetchImpl: typeof fetch = fetch): Promise<Uint8Array> {
  if (!catalogRepos.includes(repo)) throw new CatalogError(`“${repo}” is not in the catalog`);
  const res = await fetchImpl(`${base.replace(/\/+$/, "")}/${repo}/zip/refs/heads/main`, { redirect: "follow" });
  if (!res.ok) throw new CatalogError(`Download failed (${res.status}). Check that this server can reach ${new URL(base).host}.`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_DOWNLOAD) throw new CatalogError("Theme archive is too large");
  const reader = res.body?.getReader(); if (!reader) throw new CatalogError("Empty response");
  const chunks: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX_DOWNLOAD) { await reader.cancel(); throw new CatalogError("Theme archive is too large"); } chunks.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Unpack a theme archive defensively and return its files with the top-level folder stripped. */
export function unpackTheme(zip: Uint8Array): Files {
  let total = 0; let count = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zip, { filter: (f) => { total += f.originalSize; if (++count > MAX_FILES || total > MAX_UNPACKED) throw new CatalogError("Theme archive is too large when unpacked"); return true; } });
  } catch (e) { if (e instanceof CatalogError) throw e; throw new CatalogError("Not a valid ZIP archive"); }
  const names = Object.keys(raw).filter((n) => !n.endsWith("/"));
  for (const n of names) if (n.includes("\\") || n.includes("\0") || n.startsWith("/") || n.split("/").some((p) => p === "..")) throw new CatalogError(`Unsafe path in archive: ${n.slice(0, 80)}`);
  // GitHub archives wrap everything in "<repo>-<branch>/": strip it when every file shares it.
  const top = names[0]?.split("/")[0];
  const wrapped = !!top && names.every((n) => n.startsWith(top + "/")) && names.includes(`${top}/package.json`);
  const strip = wrapped ? top.length + 1 : 0;
  const files: Files = new Map();
  for (const n of names) { const p = n.slice(strip); if (p && !SKIP.test(p)) files.set(p, raw[n]); }
  if (!files.has("package.json")) throw new CatalogError("Archive has no package.json at its root — not a Ghost theme");
  return files;
}
export function themeMeta(files: Files): { name: string; version: string } {
  try { const j = JSON.parse(strFromU8(files.get("package.json") as Uint8Array)); return { name: String(j.name ?? "theme"), version: String(j.version ?? "0.0.0") }; } catch { throw new CatalogError("package.json is not valid JSON"); }
}
