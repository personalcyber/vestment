import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(__dirname, "../../../deploy/updater.sh");
const hasBash = spawnSync("bash", ["--version"]).status === 0 && spawnSync("flock", ["--version"]).status === 0;
const OLD = "1".repeat(40), NEW = "2".repeat(40);

/** A throwaway "repo" with stand-in git and docker that record what they were asked and behave as the test says. */
function world(o: { pullFails?: boolean; newIsBroken?: boolean; same?: boolean; backupFails?: boolean; noDatabase?: boolean; noContainer?: boolean; keptImageFails?: boolean; noTag?: boolean; noPull?: boolean; noCosign?: boolean; badSignature?: boolean; detached?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), "gb-updr-")); const bin = join(root, "bin"); const st = join(root, "stub"); const home = join(root, "home");
  mkdirSync(join(root, "deploy"), { recursive: true }); mkdirSync(bin); mkdirSync(st); copyFileSync(SCRIPT, join(root, "deploy", "updater.sh")); copyFileSync(resolve(__dirname, "../../../deploy/backup.cjs"), join(root, "deploy", "backup.cjs")); chmodSync(join(root, "deploy", "updater.sh"), 0o755);
  writeFileSync(join(st, "head"), OLD); writeFileSync(join(st, "new"), o.same ? OLD : NEW); if (o.pullFails) writeFileSync(join(st, "pullfail"), "1"); if (o.newIsBroken) writeFileSync(join(st, "broken"), NEW); writeFileSync(join(st, "latest"), OLD);
  for (const [flag, on] of Object.entries({ backupfail: o.backupFails, nodb: o.noDatabase, nocontainer: o.noContainer, keptfail: o.keptImageFails, notag: o.noTag, nopull: o.noPull, badsig: o.badSignature, detached: o.detached })) if (on) writeFileSync(join(st, flag), "1");
  writeFileSync(join(bin, "git"), `#!/usr/bin/env bash
S="${st}"; echo "git $*" >> "$S/calls"
case "$1" in
  rev-parse) case " $* " in *" --verify "*) [ -f "$S/notag" ] && exit 1; cat "$S/new" ;; *) cat "$S/head" ;; esac ;;
  symbolic-ref) [ -f "$S/detached" ] && exit 1; echo main ;;
  checkout) case " $* " in *" --detach refs/tags/"*) cp "$S/new" "$S/head" ;; *" --detach "*) echo "\${@: -1}" > "$S/head" ;; *" main "*) cp "$S/head" "$S/head" ;; esac ;;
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
  "inspect -f") case "$3" in *RepoDigests*) echo "ghcr.io/personalcyber/vestment@sha256:abc123" ;; *Labels*) echo vestmentproj ;; *) echo "sha256:$(cat "$S/latest")" ;; esac ;;
  "image inspect") exit 0 ;;
  "pull -q") [ -f "$S/nopull" ] && { echo "manifest unknown" >&2; exit 1; }; echo pulled > "$S/pulled"; exit 0 ;;
  "rmi "*) exit 0 ;;
  tag*) case "$2" in sha256:*) echo "\${2#sha256:}" > "$S/rollback" ;; ghost-editor-rollback:*) cp "$S/rollback" "$S/latest" ;; ghcr.io/*) cp "$S/new" "$S/latest" ;; esac ;;
esac
`); chmodSync(join(bin, "docker"), 0o755);
  if (!o.noCosign) { writeFileSync(join(bin, "cosign"), `#!/usr/bin/env bash\necho "cosign $*" >> "${st}/calls"\n[ -f "${st}/badsig" ] && { echo "no matching signatures" >&2; exit 1; }\nexit 0\n`); chmodSync(join(bin, "cosign"), 0o755); }
  const shared = join(root, "update"); mkdirSync(shared);
  const run = (request: boolean | Record<string, unknown> = true, env: Record<string, string> = {}) => { if (request) writeFileSync(join(shared, "request.json"), JSON.stringify({ id: "req123", by: "owner", ...(typeof request === "object" ? request : {}) })); return spawnSync("bash", [join(root, "deploy", "updater.sh")], { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: home, VESTMENT_WAIT_TRIES: "2", VESTMENT_WAIT_SLEEP: "0", ...env } }); };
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

  describe("release channel", () => {
    const rel = { target: "v2026.50" };
    it("pulls the release image, verifies its signature by digest, and starts it without building", () => {
      const w = world(); w.run(rel); const s = w.status(); const c = w.calls();
      expect(s).toMatchObject({ state: "done", to: NEW }); expect(c).toContain("docker pull -q ghcr.io/personalcyber/vestment:v2026.50");
      expect(c).toMatch(/cosign verify ghcr\.io\/personalcyber\/vestment@sha256:abc123 --certificate-identity-regexp .*release.*--certificate-oidc-issuer https:\/\/token\.actions\.githubusercontent\.com/);
      expect(c).toContain("docker tag ghcr.io/personalcyber/vestment@sha256:abc123 ghost-editor:latest"); expect(c).toMatch(/up -d --no-build --wait/); expect(c).not.toContain("--build");
      expect(c).toContain("git checkout -q --detach refs/tags/v2026.50"); expect(readFileSync(join(w.shared, "update.log"), "utf8")).toMatch(/Image signature verified/);
    });
    it("refuses an image whose signature fails and builds from source instead", () => {
      const w = world({ badSignature: true }); w.run(rel); const c = w.calls(); expect(w.status().state).toBe("done"); expect(c).toContain("--build"); expect(c).not.toMatch(/docker tag ghcr/);
      expect(readFileSync(join(w.shared, "update.log"), "utf8")).toMatch(/did NOT verify/);
    });
    it("does not run an unverifiable image when cosign is missing, unless verification is switched off", () => {
      const noPath = (w: ReturnType<typeof world>) => w; const a = noPath(world({ noCosign: true })); a.run(rel, { PATH: `${join(a.root, "bin")}:/usr/bin:/bin` });
      expect(a.calls()).toContain("--build"); expect(readFileSync(join(a.shared, "update.log"), "utf8")).toMatch(/cosign is not installed/);
      const b = world({ noCosign: true }); b.run(rel, { PATH: `${join(b.root, "bin")}:/usr/bin:/bin`, VESTMENT_VERIFY: "0" }); expect(b.calls()).toMatch(/up -d --no-build/); expect(b.calls()).not.toContain("--build");
    });
    it("builds from source when the image cannot be pulled, and can be told not to pull", () => {
      const a = world({ noPull: true }); a.run(rel); expect(a.status().state).toBe("done"); expect(a.calls()).toContain("--build");
      const b = world(); b.run(rel, { VESTMENT_PULL_IMAGE: "0" }); expect(b.calls()).not.toContain("docker pull"); expect(b.calls()).toContain("--build");
    });
    it("rolls back to the kept image and restores the detached/branch checkout when the release does not start", () => {
      const w = world({ newIsBroken: true }); w.run(rel); const s = w.status(); expect(s).toMatchObject({ state: "failed", step: "Rolled back" }); expect(w.head()).toBe(OLD); expect(w.calls()).toContain("git checkout -q main");
      const d = world({ newIsBroken: true, detached: true }); d.run(rel); expect(d.head()).toBe(OLD); expect(d.calls()).toContain(`git checkout -q --detach ${OLD}`);
    });
    it("rejects an unknown release and any malformed target before touching anything", () => {
      const a = world({ noTag: true }); a.run(rel); expect(a.status()).toMatchObject({ state: "failed" }); expect(a.status().message).toMatch(/does not exist/); expect(a.calls()).not.toContain("docker");
      for (const t of ["$(touch /tmp/pwned)", "v1", "main; rm -rf /", "../v2026.50", "weekly", "v2026.5", ""]) { const w = world(); w.run({ target: t }); expect(w.status(), t).toMatchObject({ state: "failed", step: "Refused" }); expect(w.calls(), t).not.toContain("git checkout"); expect(w.calls(), t).not.toContain("docker"); }
    });
    it("target main follows the branch like before", () => { const w = world(); w.run({ target: "main" }); expect(w.status()).toMatchObject({ state: "done", to: NEW }); expect(w.calls()).toContain("git pull --ff-only"); expect(w.calls()).toMatch(/--build/); expect(w.calls()).not.toContain("docker pull"); });
  });
});
