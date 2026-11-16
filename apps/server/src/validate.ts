import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
// @ts-ignore gscan ships no types
import gscan from "gscan";
import type { Files } from "@ghost-editor/core";

export interface Finding { code: string; level: string; rule: string; details?: string }
export interface ValidationReport { ok: boolean; errors: Finding[]; warnings: Finding[]; recommendations: Finding[] }

const clean = (v: unknown) => String(v ?? "").replace(/<[^>]+>/g, "");
const toFindings = (arr: any, level: string): Finding[] =>
  (Array.isArray(arr) ? arr : []).map((r: any) => ({ code: String(r.code ?? ""), level, rule: clean(r.rule), details: clean(r.details) }));

/** Validate theme files with Ghost's own validator (FR-DP-06). Errors block deploy/export. */
export async function validateTheme(files: Files, checkVersion = "v5"): Promise<ValidationReport> {
  const dir = await mkdtemp(join(tmpdir(), "gb-theme-"));
  try {
    for (const [p, v] of files) { const f = join(dir, p); await mkdir(dirname(f), { recursive: true }); await writeFile(f, v); }
    const result = await gscan.check(dir, { checkVersion });
    const res = gscan.format(result, { checkVersion }).results;
    if (!res || !Array.isArray(res.error)) throw new Error("Unexpected gscan result shape; refusing to treat theme as valid");
    const errors = toFindings(res.error, "error");
    return { ok: errors.length === 0, errors, warnings: toFindings(res.warning, "warning"), recommendations: toFindings(res.recommendation, "recommendation") };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
