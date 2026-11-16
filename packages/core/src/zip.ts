import { zipSync, strToU8 } from "fflate";
import type { Files } from "./engine.ts";

/** Deterministic ZIP (fixed mtime, sorted) of the theme files. */
export function zipFiles(files: Files): Uint8Array {
  const obj: Record<string, Uint8Array> = {};
  for (const k of [...files.keys()].sort()) { const v = files.get(k)!; obj[k] = typeof v === "string" ? strToU8(v) : v; }
  return zipSync(obj, { level: 6, mtime: new Date(Date.UTC(2026, 0, 1)) });
}
