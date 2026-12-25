import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** install.sh writes only the names in its KEYS list, and its `dc` helper removes those names from the shell environment so a stale
 *  exported variable cannot beat .env. A name Compose reads from .env that is missing from KEYS is silently never written (or never
 *  protected); a KEYS name nothing reads is dead. This pins the two lists together, plus .env.example. */
const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const keys = new Set(read("install.sh").match(/^KEYS=\(([^)]*)\)/m)![1].trim().split(/\s+/));
const interpolated = new Set(["docker-compose.yml", "docker-compose.override.yml"].flatMap((f) => [...read(f).matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((m) => m[1])));
const example = read(".env.example");

/** Compose reads these itself, not through ${...}. */
const COMPOSE_OWN = new Set(["COMPOSE_FILE", "COMPOSE_PROFILES"]);
/** Read by Compose but deliberately not in KEYS, with the reason. */
const NOT_MANAGED: Record<string, string> = {
  GB_COMMIT: "stamped in the environment by install.sh and deploy/updater.sh when they build; never written to .env",
  GB_BUILT: "stamped in the environment by install.sh and deploy/updater.sh when they build; never written to .env",
  GB_RELEASE: "the release tag, set in the environment by deploy/updater.sh when it builds a weekly release from source; never written to .env",
  GB_BROWSER: "optional build-time choice (1 puts Chromium in the image for the built-in speed test and screenshots); a person adds it to .env by hand, see docs/DEPLOY.md",
  VESTMENT_MATTERMOST_ALLOW_PRIVATE: "optional opt-in for a Mattermost on a private network or this Docker host; never asked for, so it stays out of KEYS (a hand-added .env line is kept as it is)",
  VESTMENT_UPDATE_TOKEN: "optional and never asked for: it must stay out of KEYS, because a KEYS name is rebuilt from the answers and a hand-added line would be dropped on re-run (unknown lines are kept as they are)",
};

describe("install.sh KEYS and docker-compose.yml", () => {
  it("finds the lists it compares (guards the scan itself)", () => {
    expect(keys.size).toBeGreaterThan(15); expect(keys.has("VESTMENT_PUBLIC_URL")).toBe(true); expect(interpolated.size).toBeGreaterThan(15); expect(interpolated.has("GB_PORT")).toBe(true);
  });
  it("every name Compose reads from .env is written by install.sh, or listed with a reason", () => {
    const missing = [...interpolated].filter((n) => !keys.has(n) && !(n in NOT_MANAGED)).sort();
    expect(missing, "add each to KEYS in install.sh (and set it in build_env), or to NOT_MANAGED with a reason").toEqual([]);
  });
  it("every name in KEYS is read by Compose", () => {
    const dead = [...keys].filter((n) => !COMPOSE_OWN.has(n) && !interpolated.has(n)).sort();
    expect(dead, "nothing in docker-compose*.yml reads these").toEqual([]);
  });
  it("every name in KEYS is shown in .env.example, commented out or not", () => {
    const undocumented = [...keys].filter((n) => !new RegExp(`^#?\\s*${n}=`, "m").test(example)).sort();
    expect(undocumented).toEqual([]);
  });
  it("the not-managed list holds only names Compose reads that are not in KEYS", () => {
    for (const n of Object.keys(NOT_MANAGED)) { expect(interpolated.has(n), `${n} is no longer read by Compose`).toBe(true); expect(keys.has(n), `${n} is in KEYS now`).toBe(false); }
  });
});
