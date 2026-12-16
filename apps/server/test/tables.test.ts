import { describe, it, expect } from "vitest";
import { boot } from "./helpers.ts";
import { dataTables } from "../src/db.ts";
import { collect, type Groups } from "../src/migrate.ts";

/**
 * Moving an install (migrate.ts) copies chosen tables by name. This fails when a table is added that migrate neither copies nor is listed
 * here as deliberately left behind, so the decision is made when the table is created and not discovered after a move.
 */
const NOT_MOVED: Record<string, string> = {
  theme_thumbs: "derived dashboard pictures (data/thumbs); the new install redraws them",
  owner: "legacy single-owner row, replaced by users",
  api_token: "legacy single token, replaced by api_tokens",
  sessions: "people sign in again on the new install",
  login_challenges: "short-lived sign-in state",
  invites: "invite links are tied to the old address",
  passkeys: "bound to the old address (relying party), so they cannot move",
  rate_hits: "one-minute rate-limit counters, meaningless after a move",
  captcha_used: "one-time ids of solved self-hosted CAPTCHA challenges, valid for ten minutes",
  form_blocked: "daily counts of refused form attempts (statistics only)",
  form_blocked_minute: "per-minute counts of refused form attempts, only used to size the next notification",
  audit: "the tamper-evident log stays with the install it describes",
  deploys: "deploy history of the old install",
  audits: "SEO audit reports of the old install",
  bulk_changes: "undo records for the old install's live sites",
  missing: "missing-page reports collected by the old install",
  digest_marks: "a digest starts from the moment it is switched on, so what it already reported does not travel (digest_subs does)",
};

describe("tables and moving an install", () => {
  it("every table is either copied by migrate or listed as deliberately not moved", () => {
    const b = boot(); const all: Groups = { users: true, sites: true, themes: true, library: true, submissions: true, settings: true };
    const copied = new Set(Object.keys(collect({ db: b.db, kek: b.kek, assetDir: b.dir }, all).data));
    const tables = dataTables(b.db);
    expect(tables.filter((t) => !copied.has(t) && !(t in NOT_MOVED))).toEqual([]);
    expect(Object.keys(NOT_MOVED).filter((t) => !tables.includes(t) || copied.has(t))).toEqual([]);
  });
});
