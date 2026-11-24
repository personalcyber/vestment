import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(__dirname, "../../../deploy/updater.sh");
const hasBash = spawnSync("bash", ["--version"]).status === 0 && spawnSync("flock", ["--version"]).status === 0;
const OLD = "1".repeat(40), NEW = "2".repeat(40);

/** A throwaway "repo" with stand-in git and docker that record what they were asked and behave as the test says. */
function world(o: { pullFails?: boolean; newIsBroken?: boolean; same?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), "gb-updr-")); const bin = join(root, "bin"); const st = join(root, "stub"); const home = join(root, "home");
  mkdirSync(join(root, "deploy"), { recursive: true }); mkdirSync(bin); mkdirSync(st); copyFileSync(SCRIPT, join(root, "deploy", "updater.sh")); chmodSync(join(root, "deploy", "updater.sh"), 0o755);
  writeFileSync(join(st, "head"), OLD); writeFileSync(join(st, "new"), o.same ? OLD : NEW); if (o.pullFails) writeFileSync(join(st, "pullfail"), "1"); if (o.newIsBroken) writeFileSync(join(st, "broken"), NEW);
  writeFileSync(join(bin, "git"), `#!/usr/bin/env bash
S="${st}"; echo "git $*" >> "$S/calls"
case "$1" in
  rev-parse) cat "$S/head" ;;
  fetch) exit 0 ;;
  pull) [ -f "$S/pullfail" ] && { echo "fatal: Not possible to fast-forward" >&2; exit 1; }; cp "$S/new" "$S/head" ;;
  reset) echo "$3" > "$S/head" ;;
esac
`); chmodSync(join(bin, "git"), 0o755);
  writeFileSync(join(bin, "docker"), `#!/usr/bin/env bash
S="${st}"; echo "docker $* GB_COMMIT=\${GB_COMMIT:-}" >> "$S/calls"
case "$2" in
  up) cp "$S/head" "$S/built"; case " $* " in *" --wait "*) [ -f "$S/broken" ] && [ "$(cat "$S/built")" = "$(cat "$S/broken")" ] && exit 1 ;; esac; exit 0 ;;
esac
`); chmodSync(join(bin, "docker"), 0o755);
  const shared = join(root, "update"); mkdirSync(shared);
  const run = (request = true) => { if (request) writeFileSync(join(shared, "request.json"), JSON.stringify({ id: "req123", by: "owner" })); return spawnSync("bash", [join(root, "deploy", "updater.sh")], { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: home, VESTMENT_WAIT_TRIES: "2", VESTMENT_WAIT_SLEEP: "0" } }); };
  const status = () => JSON.parse(readFileSync(join(shared, "status.json"), "utf8")); const calls = () => readFileSync(join(st, "calls"), "utf8");
  return { root, shared, run, status, calls, head: () => readFileSync(join(st, "head"), "utf8").trim() };
}

describe.skipIf(!hasBash)("deploy/updater.sh", () => {
  it("does nothing but check in when there is no request", () => {
    const w = world(); w.run(false); expect(JSON.parse(readFileSync(join(w.shared, "watcher.json"), "utf8")).commit).toBe(OLD); expect(existsSync(join(w.shared, "status.json"))).toBe(false); expect(existsSync(join(w.root, "stub", "built"))).toBe(false);
  });
  it("pulls, rebuilds with the new commit baked in, waits for the editor to be healthy through Compose and reports done", () => {
    const w = world(); w.run(); const s = w.status(); expect(s).toMatchObject({ id: "req123", state: "done", from: OLD, to: NEW }); expect(s.message).toBe("Updated 1111111 to 2222222");
    expect(w.calls()).toContain("git pull --ff-only"); expect(w.calls()).toMatch(new RegExp(`docker compose up -d --build --wait --wait-timeout 120 GB_COMMIT=${NEW}`)); expect(existsSync(join(w.shared, "request.json"))).toBe(false);
    expect(readFileSync(join(w.shared, "update.log"), "utf8")).toContain("Updated 1111111 to 2222222");
  });
  it("rolls back to the old commit when the new version does not start", () => {
    const w = world({ newIsBroken: true }); w.run(); const s = w.status(); expect(s.state).toBe("failed"); expect(s.step).toBe("Rolled back"); expect(w.head()).toBe(OLD);
    expect(w.calls()).toMatch(new RegExp(`--wait --wait-timeout 120 GB_COMMIT=${OLD}`)); expect(w.calls()).not.toContain("exec"); expect(s.message).toMatch(/restored/);
  });
  it("leaves everything alone when git cannot fast-forward", () => {
    const w = world({ pullFails: true }); w.run(); const s = w.status(); expect(s.state).toBe("failed"); expect(s.message).toMatch(/Nothing was changed/); expect(w.calls()).not.toContain("docker compose up"); expect(w.head()).toBe(OLD);
  });
  it("says so when already up to date, and ignores a request without a clean id", () => {
    const w = world({ same: true }); w.run(); expect(w.status()).toMatchObject({ state: "done", message: "Already up to date" }); expect(w.calls()).not.toContain("docker compose up");
    const x = world(); writeFileSync(join(x.shared, "request.json"), `{"id":"$(touch /tmp/pwned)"}`); x.run(false); expect(existsSync(join(x.shared, "status.json"))).toBe(false); expect(existsSync(join(x.shared, "request.json"))).toBe(false);
  });
});
