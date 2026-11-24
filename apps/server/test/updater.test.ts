import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(__dirname, "../../../deploy/updater.sh");
const hasBash = spawnSync("bash", ["--version"]).status === 0 && spawnSync("flock", ["--version"]).status === 0;
const OLD = "1".repeat(40), NEW = "2".repeat(40);

/** A throwaway "repo" with stand-in git and docker that record what they were asked and behave as the test says. */
function world(o: { pullFails?: boolean; newIsBroken?: boolean; same?: boolean; backupFails?: boolean; noDatabase?: boolean; noContainer?: boolean; keptImageFails?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), "gb-updr-")); const bin = join(root, "bin"); const st = join(root, "stub"); const home = join(root, "home");
  mkdirSync(join(root, "deploy"), { recursive: true }); mkdirSync(bin); mkdirSync(st); copyFileSync(SCRIPT, join(root, "deploy", "updater.sh")); copyFileSync(resolve(__dirname, "../../../deploy/backup.cjs"), join(root, "deploy", "backup.cjs")); chmodSync(join(root, "deploy", "updater.sh"), 0o755);
  writeFileSync(join(st, "head"), OLD); writeFileSync(join(st, "new"), o.same ? OLD : NEW); if (o.pullFails) writeFileSync(join(st, "pullfail"), "1"); if (o.newIsBroken) writeFileSync(join(st, "broken"), NEW); writeFileSync(join(st, "latest"), OLD);
  for (const [flag, on] of Object.entries({ backupfail: o.backupFails, nodb: o.noDatabase, nocontainer: o.noContainer, keptfail: o.keptImageFails })) if (on) writeFileSync(join(st, flag), "1");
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
case "$1 $2" in
  "compose up")
    case " $* " in *" --build "*) cp "$S/head" "$S/latest" ;; *) [ -f "$S/keptfail" ] && exit 1 ;; esac   # a build bakes the commit in; --no-build runs whatever "latest" is
    cp "$S/latest" "$S/built"; case " $* " in *" --wait "*) [ -f "$S/broken" ] && [ "$(cat "$S/built")" = "$(cat "$S/broken")" ] && exit 1 ;; esac; exit 0 ;;
  "compose ps") [ -f "$S/nocontainer" ] || echo cid1 ;;
  "compose run") cat > "$S/backup_script"; [ -f "$S/backupfail" ] && { echo "disk full" >&2; exit 1; }; [ -f "$S/nodb" ] && { echo "BACKUP_SKIPPED no database yet"; exit 0; }; echo "BACKUP_OK $(printf '%s\n' "$@" | sed -n 's/^GB_BACKUP_NAME=//p')" ;;
  "inspect -f") case "$3" in *Labels*) echo vestmentproj ;; *) echo "sha256:$(cat "$S/latest")" ;; esac ;;
  "image inspect") exit 0 ;;
  tag*) case "$2" in sha256:*) echo "\${2#sha256:}" > "$S/rollback" ;; ghost-editor-rollback:*) cp "$S/rollback" "$S/latest" ;; esac ;;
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
  it("takes an update backup with the current image, from the repo's script, before it builds", () => {
    const w = world(); w.run(); const c = w.calls(); const log = readFileSync(join(w.shared, "update.log"), "utf8");
    expect(c).toMatch(/docker compose run --rm -T --no-deps -e GB_BACKUP_NAME=pre-update-\d{8}T\d{6}Z-1111111\.db ghost-editor node -/);
    expect(c.indexOf("compose run")).toBeLessThan(c.indexOf("--build")); expect(c).toContain("docker tag sha256:" + OLD + " ghost-editor-rollback:vestmentproj");
    expect(c.indexOf("docker tag")).toBeLessThan(c.indexOf("--build")); expect(readFileSync(join(w.root, "stub", "backup_script"), "utf8")).toBe(readFileSync(resolve(__dirname, "../../../deploy/backup.cjs"), "utf8"));
    expect(log).toMatch(/BACKUP_OK pre-update-\d{8}T\d{6}Z-1111111\.db/);
  });
  it("rolls back to the kept image without rebuilding, and says the database was not restored", () => {
    const w = world({ newIsBroken: true }); w.run(); const s = w.status(); const c = w.calls();
    expect(s.state).toBe("failed"); expect(s.step).toBe("Rolled back"); expect(w.head()).toBe(OLD); expect(readFileSync(join(w.root, "stub", "latest"), "utf8").trim()).toBe(OLD);
    expect(c).toContain("docker tag ghost-editor-rollback:vestmentproj ghost-editor:latest"); expect(c).toMatch(/up -d --no-build --wait --wait-timeout 120/); expect(c.match(/--build/g)!.length, "only the update itself builds").toBe(1);
    expect(c).not.toContain("exec"); expect(s.message).toMatch(/kept image/); expect(s.message).toMatch(/database was not restored/); expect(s.message).toMatch(/backups\/pre-update-\d{8}T\d{6}Z-1111111\.db/);
  });
  it("rebuilds the old commit when there is no kept image, or the kept image does not start", () => {
    for (const o of [{ noContainer: true }, { keptImageFails: true }]) {
      const w = world({ newIsBroken: true, ...o }); w.run(); const s = w.status(); const c = w.calls();
      expect(s.state, JSON.stringify(o)).toBe("failed"); expect(s.step).toBe("Rolled back"); expect(s.message).not.toMatch(/kept image/); expect(w.head()).toBe(OLD);
      expect(c.match(/--build/g)!.length, JSON.stringify(o)).toBe(2); expect(c).toMatch(new RegExp(`--build --wait --wait-timeout 120 GB_COMMIT=${OLD}`));
    }
  });
  it("stops before building when the backup fails, and leaves the clone where it was", () => {
    const w = world({ backupFails: true }); w.run(); const s = w.status(); const c = w.calls();
    expect(s).toMatchObject({ state: "failed", step: "Backing up", to: OLD }); expect(s.message).toMatch(/Nothing was changed/); expect(c).not.toContain("--build"); expect(w.head()).toBe(OLD);
    expect(readFileSync(join(w.shared, "update.log"), "utf8")).toContain("disk full");
  });
  it("carries on when there is no database yet (nothing to back up), and does not claim a backup", () => {
    const w = world({ noDatabase: true, newIsBroken: true }); w.run(); const s = w.status(); expect(s.step).toBe("Rolled back"); expect(s.message).not.toMatch(/backup/);
    expect(readFileSync(join(w.shared, "update.log"), "utf8")).toContain("BACKUP_SKIPPED no database yet");
  });
  it("leaves everything alone when git cannot fast-forward", () => {
    const w = world({ pullFails: true }); w.run(); const s = w.status(); expect(s.state).toBe("failed"); expect(s.message).toMatch(/Nothing was changed/); expect(w.calls()).not.toContain("docker compose up"); expect(w.calls()).not.toContain("compose run"); expect(w.head()).toBe(OLD);
  });
  it("says so when already up to date, and ignores a request without a clean id", () => {
    const w = world({ same: true }); w.run(); expect(w.status()).toMatchObject({ state: "done", message: "Already up to date" }); expect(w.calls()).not.toContain("docker compose up"); expect(w.calls()).not.toContain("compose run"); expect(w.calls()).not.toContain("docker tag");
    const x = world(); writeFileSync(join(x.shared, "request.json"), `{"id":"$(touch /tmp/pwned)"}`); x.run(false); expect(existsSync(join(x.shared, "status.json"))).toBe(false); expect(existsSync(join(x.shared, "request.json"))).toBe(false);
  });
});
