#!/usr/bin/env node
// CHANGELOG.md helper for the weekly release (see docs/DEPLOY.md "Update channels").
//   node scripts/release-notes.mjs v2026.50            print that version's entry (the GitHub release notes); exit 1 if it is missing or empty
//   node scripts/release-notes.mjs --draft v2026.50    print a starting point for the entry from the commits since the last release, to edit by hand
// Entries look like:  ## v2026.50 (2026-12-14)  followed by ### Added / Changed / Fixed / Security lists.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

export const TAG = /^v\d{4}\.\d{2}$/;
/** The text of one version's entry (without its heading), or null when there is none or it is empty. */
export function entryFor(changelog, tag) {
  if (!TAG.test(tag)) return null;
  const lines = changelog.split("\n"); const start = lines.findIndex((l) => l.startsWith(`## ${tag}`) && /^## v\d{4}\.\d{2}(\s|$)/.test(l));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## ")); if (end < 0) end = lines.length;
  const body = lines.slice(start + 1, end).join("\n").trim();
  return body.split("\n").some((l) => l.trim() && !l.startsWith("###")) ? body : null;   // headings with nothing under them are not an entry
}
/** A draft entry: one bullet per commit since `since` (a tag), under Changed, for a person to sort into Added / Changed / Fixed / Security. */
export function draftFor(tag, subjects, date = new Date().toISOString().slice(0, 10)) {
  return `## ${tag} (${date})\n\n### Added\n\n### Changed\n${subjects.map((s) => `- ${s}`).join("\n")}\n\n### Fixed\n\n### Security\n`;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2); const draft = args[0] === "--draft"; const tag = draft ? args[1] : args[0];
  if (!TAG.test(tag ?? "")) { console.error("usage: release-notes.mjs [--draft] vYYYY.WW"); process.exit(2); }
  if (draft) {
    let last = ""; try { last = execFileSync("git", ["describe", "--tags", "--abbrev=0", "--match", "v[0-9][0-9][0-9][0-9].[0-9][0-9]"], { encoding: "utf8" }).trim(); } catch { /* first release */ }
    const subjects = execFileSync("git", ["log", "--no-merges", "--pretty=%s", last ? `${last}..HEAD` : "HEAD"], { encoding: "utf8" }).split("\n").filter(Boolean);
    console.log(draftFor(tag, subjects));
  } else {
    const e = entryFor(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"), tag);
    if (!e) { console.error(`CHANGELOG.md has no entry for ${tag}. Add one (node scripts/release-notes.mjs --draft ${tag} prints a starting point) and merge it before the release runs.`); process.exit(1); }
    console.log(e);
  }
}
