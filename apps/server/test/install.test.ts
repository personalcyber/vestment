import { describe, it, expect } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const haveDocker = spawnSync("docker", ["compose", "version"]).status === 0;
const tmp = () => mkdtempSync(join(tmpdir(), "gb-install-"));
/** A stand-in `ss` that reports nothing listening, so these tests do not depend on which ports this machine is using (the real editor may hold 4747). */
const QUIET = (() => { const d = mkdtempSync(join(tmpdir(), "gb-quiet-")); writeFileSync(join(d, "ss"), '#!/bin/sh\necho "State Recv-Q Send-Q Local Address:Port Peer Address:Port"\n'); chmodSync(join(d, "ss"), 0o755); return d; })();

/** `docker compose config --format json` for an env file, with the profile(s) set through the file. */
function compose(env: string, file?: string): any {
  const d = tmp(); const f = file ?? join(d, ".env"); if (!file) writeFileSync(f, env);
  const r = spawnSync("docker", ["compose", "--env-file", f, "--project-directory", ROOT, "config", "--format", "json"], { encoding: "utf8", env: { PATH: process.env.PATH!, HOME: process.env.HOME! } });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

describe.skipIf(!haveDocker)("docker-compose profiles", () => {
  it("defaults to only the editor, with safe local defaults", () => {
    const c = compose("");
    expect(Object.keys(c.services)).toEqual(["ghost-editor"]);
    const e = c.services["ghost-editor"].environment;
    expect(e.VESTMENT_PUBLIC_URL).toBe("http://localhost:4747"); expect(e.VESTMENT_SECURE_COOKIES).toBe("0"); expect(e.VESTMENT_TRUST_PROXY).toBe("0");
  });
  it("Caddy and cloudflared wait for the editor's health check, which the image defines once", () => {
    const c = compose("COMPOSE_PROFILES=caddy,tunnel\nGB_DOMAIN=editor.example.com\nCOMPOSE_FILE=docker-compose.yml\nTUNNEL_TOKEN=x\n");
    for (const svc of ["caddy", "cloudflared"]) expect(c.services[svc].depends_on["ghost-editor"], svc).toMatchObject({ condition: "service_healthy" });
    expect(c.services["ghost-editor"].healthcheck, "the probe lives in the Dockerfile, not in compose").toBeUndefined();
    expect(readFileSync(join(ROOT, "Dockerfile"), "utf8")).toMatch(/^HEALTHCHECK .*\/api\/health/m);
  });
  it("the caddy profile adds Caddy on 80/443 and keeps the editor on loopback", () => {
    const c = compose("COMPOSE_PROFILES=caddy\nGB_DOMAIN=editor.example.com\nGB_DNS_PLUGIN=cloudflare\nCOMPOSE_FILE=docker-compose.yml\n");
    expect(Object.keys(c.services).sort()).toEqual(["caddy", "ghost-editor"]);
    expect(c.services.caddy.ports.map((p: any) => `${p.published}/${p.protocol}`).sort()).toEqual(["443/tcp", "443/udp", "80/tcp"]);
    expect(c.services.caddy.build.args.DNS_PLUGIN).toBe("cloudflare");
    expect(c.services["ghost-editor"].ports ?? []).toEqual([]);   // Caddy reaches ghost-editor:4747 over the compose network
  });
  it("none mode publishes the editor on this machine only, or every interface when asked", () => {
    const one = (env: string) => compose(env).services["ghost-editor"].ports.map((p: any) => `${p.host_ip}:${p.published}->${p.target}`);
    expect(one("")).toEqual(["127.0.0.1:4747->4747"]); expect(one("GB_BIND=0.0.0.0\n")).toEqual(["0.0.0.0:4747->4747"]);
  });
  it("caddy and tunnel never publish the editor, whatever GB_BIND says", () => {
    for (const env of ["COMPOSE_PROFILES=caddy\nGB_DOMAIN=e.example.com\nGB_DNS_PLUGIN=cloudflare\nCOMPOSE_FILE=docker-compose.yml\nGB_BIND=0.0.0.0\n", "COMPOSE_PROFILES=tunnel\nTUNNEL_TOKEN=abc\nCOMPOSE_FILE=docker-compose.yml\nGB_BIND=0.0.0.0\n"])
      expect(compose(env).services["ghost-editor"].ports ?? []).toEqual([]);
  });
  it("the tunnel profile adds cloudflared with no published ports", () => {
    const c = compose("COMPOSE_PROFILES=tunnel\nTUNNEL_TOKEN=abc\nCOMPOSE_FILE=docker-compose.yml\n");
    expect(Object.keys(c.services).sort()).toEqual(["cloudflared", "ghost-editor"]);
    expect(c.services.cloudflared.ports ?? []).toEqual([]); expect(c.services.cloudflared.environment.TUNNEL_TOKEN).toBe("abc");
  });
  it("settings come from the env file", () => {
    const e = compose("VESTMENT_PUBLIC_URL='https://e.example.com'\nVESTMENT_SECURE_COOKIES=1\nVESTMENT_TRUST_PROXY=1\n").services["ghost-editor"].environment;
    expect(e.VESTMENT_PUBLIC_URL).toBe("https://e.example.com"); expect(e.VESTMENT_SECURE_COOKIES).toBe("1"); expect(e.VESTMENT_TRUST_PROXY).toBe("1");
  });
});

// ---- install.sh (non-interactive core) ----
const parseEnv = (f: string) => Object.fromEntries(readFileSync(f, "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^'(.*)'$/s, "$1")]; }));
function install(answers: Record<string, string>, extra: string[] = [], file?: string) {
  const f = file ?? join(tmp(), ".env");
  const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--dry-run", "--env-file", f, ...extra], { encoding: "utf8", cwd: ROOT, env: { PATH: `${QUIET}:${process.env.PATH}`, HOME: process.env.HOME!, GB_VERIFY_TOKEN: "no", ...answers } });
  return { ...r, out: `${r.stdout}${r.stderr}`, f, env: existsSync(f) ? parseEnv(f) : {} };
}
/** A tunnel token has the real shape: base64 of {"a":account,"t":tunnel,"s":secret}. */
const TUN = Buffer.from(JSON.stringify({ a: "0".repeat(32), t: "11111111-2222-3333-4444-555555555555", s: "c2VjcmV0" })).toString("base64");
const CF = { GB_MODE: "caddy", GB_DOMAIN: "editor.example.com", GB_DNS_PROVIDER: "cloudflare", GB_DNS_TOKEN: "tok123", GB_ACME_EMAIL: "me@example.com" };

describe("install.sh update channel", () => {
  const chan = join(ROOT, "update", "channel.json"); const clear = () => rmSync(join(ROOT, "update"), { recursive: true, force: true });
  const read = () => (existsSync(chan) ? JSON.parse(readFileSync(chan, "utf8")).channel : null);
  it("a new install defaults to weekly; --channel and GB_CHANNEL choose explicitly; a bad value is refused", () => {
    clear(); try {
      expect(install(CF).status).toBe(0); expect(read()).toBe("weekly");
      expect(install(CF, ["--channel", "source"]).status).toBe(0); expect(read()).toBe("source");
      expect(install({ ...CF, GB_CHANNEL: "weekly" }).status).toBe(0); expect(read()).toBe("weekly");
      const bad = install(CF, ["--channel", "nightly"]); expect(bad.status).toBe(2); expect(bad.out).toMatch(/weekly or source/);
      expect(install({ ...CF, GB_CHANNEL: "nightly" }).status).toBe(2);
    } finally { clear(); }
  });
  it("an existing install that never chose keeps following source: nothing is written unless asked", () => {
    clear(); try {
      const f = join(tmp(), ".env"); expect(install(CF, [], f).status).toBe(0); clear();
      expect(install(CF, [], f).status).toBe(0); expect(read()).toBeNull();
      expect(install(CF, ["--channel", "weekly"], f).status).toBe(0); expect(read()).toBe("weekly");
    } finally { clear(); }
  });
});

describe("install.sh --yes --dry-run", () => {
  it("caddy + cloudflare", () => {
    const r = install(CF); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "caddy", VESTMENT_PUBLIC_URL: "https://editor.example.com", VESTMENT_SECURE_COOKIES: "1", VESTMENT_TRUST_PROXY: "1", GB_DOMAIN: "editor.example.com", GB_DNS_PLUGIN: "cloudflare", GB_ACME_EMAIL: "me@example.com", DNS_API_TOKEN: "tok123" });
    expect(r.env.TUNNEL_TOKEN).toBeUndefined(); expect(r.out).toContain("docker compose up -d --build"); expect(r.out).not.toContain("tok123");
  });
  it("caddy + digitalocean", () => { const r = install({ ...CF, GB_DNS_PROVIDER: "digitalocean" }); expect(r.status, r.out).toBe(0); expect(r.env).toMatchObject({ GB_DNS_PLUGIN: "digitalocean", DNS_API_TOKEN: "tok123" }); });
  it("caddy + route53 needs the three AWS values and no token", () => {
    const { GB_DNS_TOKEN, ...rest } = CF;
    const r = install({ ...rest, GB_DNS_PROVIDER: "route53", GB_AWS_ACCESS_KEY_ID: "AKIA1", GB_AWS_SECRET_ACCESS_KEY: "sec", GB_AWS_REGION: "us-east-1" }); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ GB_DNS_PLUGIN: "route53", AWS_ACCESS_KEY_ID: "AKIA1", AWS_SECRET_ACCESS_KEY: "sec", AWS_REGION: "us-east-1" }); expect(r.env.DNS_API_TOKEN).toBeUndefined();
    const miss = install({ ...rest, GB_DNS_PROVIDER: "route53", GB_AWS_ACCESS_KEY_ID: "AKIA1" }); expect(miss.status).toBe(2); expect(miss.out).toContain("GB_AWS_SECRET_ACCESS_KEY");
  });
  it("caddy + namecheap needs the API user", () => {
    const r = install({ ...CF, GB_DNS_PROVIDER: "namecheap", GB_NAMECHEAP_USER: "nc-user" }); expect(r.status, r.out).toBe(0); expect(r.env).toMatchObject({ GB_DNS_PLUGIN: "namecheap", NAMECHEAP_USER: "nc-user", DNS_API_TOKEN: "tok123" });
    const miss = install({ ...CF, GB_DNS_PROVIDER: "namecheap" }); expect(miss.status).toBe(2); expect(miss.out).toContain("GB_NAMECHEAP_USER");
  });
  it("tunnel", () => {
    const r = install({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: TUN }); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", VESTMENT_PUBLIC_URL: "https://editor.example.com", VESTMENT_SECURE_COOKIES: "1", VESTMENT_TRUST_PROXY: "cloudflare", TUNNEL_TOKEN: TUN });
    expect(r.env.GB_DNS_PLUGIN).toBeUndefined(); expect(r.out).toContain("http://ghost-editor:4747");
  });
  it("none with a LAN http address never sets Secure cookies or trusts a proxy", () => {
    const r = install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747" }); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "", VESTMENT_PUBLIC_URL: "http://192.168.1.5:4747", VESTMENT_SECURE_COOKIES: "0", VESTMENT_TRUST_PROXY: "0" });
    const https = install({ GB_MODE: "none", GB_DOMAIN: "https://editor.example.com" }); expect(https.env).toMatchObject({ VESTMENT_PUBLIC_URL: "https://editor.example.com", VESTMENT_SECURE_COOKIES: "1", VESTMENT_TRUST_PROXY: "0" });
  });
  it("normalises the domain and refuses a path or port (caddy/tunnel)", () => {
    expect(install({ ...CF, GB_DOMAIN: "https://Editor.Example.com/" }).env).toMatchObject({ GB_DOMAIN: "editor.example.com", VESTMENT_PUBLIC_URL: "https://editor.example.com" });
    for (const bad of ["editor.example.com/app", "editor.example.com:8443", "ed itor.example.com", "-bad.example.com"]) { const r = install({ ...CF, GB_DOMAIN: bad }); expect(r.status, bad).toBe(2); expect(r.out).toContain("GB_DOMAIN"); }
  });
  it("a token with $ # spaces and double quotes survives .env and compose; one with a single quote is refused", () => {
    const tok = 'a$b #c "d" e\\f'; const r = install({ ...CF, GB_DNS_TOKEN: tok }); expect(r.status, r.out).toBe(0); expect(r.env.DNS_API_TOKEN).toBe(tok);
    if (haveDocker) expect(compose("", r.f).services.caddy.environment.DNS_API_TOKEN.replace(/\$\$/g, "$")).toBe(tok); // `config` prints a literal $ as $$
    const bad = install({ ...CF, GB_DNS_TOKEN: "it's" }); expect(bad.status).toBe(2); expect(bad.out).toContain("GB_DNS_TOKEN");
  });
  it("the env file is mode 600, even when it already existed with looser permissions", () => {
    const f = join(tmp(), ".env"); writeFileSync(f, "OLD=1\n"); chmodSync(f, 0o644);
    expect(install(CF, [], f).status).toBe(0); expect(statSync(f).mode & 0o777).toBe(0o600);
  });
  it("missing or unknown answers exit 2 and name the problem", () => {
    const { GB_DNS_TOKEN, ...noTok } = CF; const a = install(noTok); expect(a.status).toBe(2); expect(a.out).toContain("GB_DNS_TOKEN");
    const b = install({ ...CF, GB_DNS_PROVIDER: "godaddy" }); expect(b.status).toBe(2); expect(b.out).toContain("GB_DNS_PROVIDER");
    const c = install({ ...CF, GB_MODE: "nginx" }); expect(c.status).toBe(2); expect(c.out).toContain("GB_MODE");
    expect(install({ GB_MODE: "tunnel", GB_DOMAIN: "e.example.com" }).out).toContain("GB_TUNNEL_TOKEN");
  });
  it("warns that forms need a public address when the editor is not internet-reachable", () => {
    const r = install({ ...CF, GB_INTERNET: "no" }); expect(r.status).toBe(0); expect(r.out).toMatch(/forms/i);
    expect(install(CF).out).not.toMatch(/WARNING.*forms/i);
  });
  it("optional AI and PageSpeed answers are written only when given", () => {
    expect(install(CF).env.OLLAMA_URL).toBeUndefined();
    expect(install({ ...CF, GB_OLLAMA_URL: "http://host.docker.internal:11434/v1", GB_OLLAMA_MODEL: "qwen3", GB_PSI_KEY: "k" }).env).toMatchObject({ OLLAMA_URL: "http://host.docker.internal:11434/v1", OLLAMA_MODEL: "qwen3", VESTMENT_PSI_KEY: "k" });
  });
});

// ---- install.sh (interactive walkthrough, re-runs) ----
/** Run the real prompts, feeding `lines` on stdin (no TTY). */
function walk(lines: string[], file?: string, extra: string[] = [], env: Record<string, string> = {}) {
  const f = file ?? join(tmp(), ".env");
  const r = spawnSync("bash", [join(ROOT, "install.sh"), "--dry-run", "--env-file", f, ...extra], { encoding: "utf8", cwd: ROOT, input: [...lines, ""].join("\n") + "\n" /* the last question is the update channel: Enter takes the default */, env: { PATH: `${QUIET}:${process.env.PATH}`, HOME: process.env.HOME!, GB_VERIFY_TOKEN: "no", ...env } });
  return { ...r, out: `${r.stdout}${r.stderr}`, f, env: existsSync(f) ? parseEnv(f) : {} };
}
// answer order: mode, domain, reachable from the internet, then mode specifics, then optional AI endpoint / model / PageSpeed key
const CADDY_CF = ["1", "Editor.Example.com", "y", "1", "tok123", "me@example.com", "", "", ""];

describe("install.sh interactive", () => {
  it("a walkthrough gives the same .env as the --yes run", () => {
    const w = walk(CADDY_CF); expect(w.status, w.out).toBe(0);
    expect(w.env).toEqual(install(CF).env); expect(w.out).not.toContain("tok123");
  });
  it("re-asks on an invalid choice or domain instead of failing", () => {
    const w = walk(["9", "1", "not a domain", "Editor.Example.com", "y", "1", "tok123", "me@example.com", "", "", ""]); expect(w.status, w.out).toBe(0); expect(w.env.GB_DOMAIN).toBe("editor.example.com");
  });
  it("the tunnel and no-proxy paths", () => {
    const t = walk(["2", "editor.example.com", "y", TUN, "", "", ""]); expect(t.status, t.out).toBe(0); expect(t.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", TUNNEL_TOKEN: TUN });
    const n = walk(["3", "192.168.1.5:4747", "n", "n", "n", "", "", ""]); expect(n.status, n.out).toBe(0); expect(n.env).toMatchObject({ COMPOSE_PROFILES: "", VESTMENT_SECURE_COOKIES: "0", VESTMENT_TRUST_PROXY: "0" }); expect(n.out).toMatch(/forms/i);
  });
  it("a re-run offers existing values, keeps secrets on empty input, and keeps unrelated keys", () => {
    const f = join(tmp(), ".env"); expect(install(CF, [], f).status).toBe(0); writeFileSync(f, readFileSync(f, "utf8") + "FOO='bar'\n");
    const w = walk(["", "", "", "", "", "", "", "", "", ""], f); expect(w.status, w.out).toBe(0);
    expect(w.env).toMatchObject({ DNS_API_TOKEN: "tok123", GB_DOMAIN: "editor.example.com", FOO: "bar" }); expect(w.out).not.toContain("tok123");
  });
  it("switching caddy to tunnel drops the stale Caddy keys", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); writeFileSync(f, readFileSync(f, "utf8") + "FOO='bar'\n");
    const r = install({ GB_MODE: "tunnel", GB_TUNNEL_TOKEN: TUN }, [], f); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", TUNNEL_TOKEN: TUN, GB_DOMAIN: "editor.example.com", FOO: "bar" });
    for (const k of ["DNS_API_TOKEN", "GB_DNS_PLUGIN", "GB_ACME_EMAIL"]) expect(r.env[k], k).toBeUndefined();
  });
  it("declining the overwrite leaves the file byte-identical", () => {
    const f = join(tmp(), ".env"); writeFileSync(f, "KEEP='me'\n"); const before = readFileSync(f, "utf8");
    const w = walk([...CADDY_CF, "n"], f); expect(w.status).toBe(0); expect(readFileSync(f, "utf8")).toBe(before);
  });
  it("input ending mid-way exits 1 and writes nothing", () => {
    const w = walk(["1", "editor.example.com", "y"]); expect(w.status).toBe(1); expect(w.out).toMatch(/input ended/i); expect(existsSync(w.f)).toBe(false);
  });
});

// ---- fixes from the branch review ----
/** Run install.sh for real (no --dry-run) with stand-in docker/git/curl on the PATH; returns what was called. */
function stubbed(answers: Record<string, string>, args: string[], file: string, cwd = ROOT) {
  const bin = tmp(); const log = join(bin, "calls.log");
  for (const [name, body] of Object.entries({ docker: 'echo "docker $*" >> "$STUB_LOG"; [ "$1 $2" = "compose ps" ] && exit 0; exit 0', git: 'echo "git $*" >> "$STUB_LOG"', curl: "exit 0", getent: "exit 0", ss: 'echo State' })) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
  const r = spawnSync("bash", [join(ROOT, "install.sh"), ...args, "--env-file", file], { encoding: "utf8", cwd, env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME!, STUB_LOG: log, GB_VERIFY_TOKEN: "no", ...answers } });
  return { ...r, out: `${r.stdout}${r.stderr}`, calls: existsSync(log) ? readFileSync(log, "utf8") : "", env: existsSync(file) ? parseEnv(file) : {} };
}

describe("install.sh start-up path and re-runs", () => {
  it("switching caddy to tunnel stops the old Caddy, then starts the stack", () => {
    const f = join(tmp(), ".env"); install(CF, [], f);
    const r = stubbed({ GB_MODE: "tunnel", GB_TUNNEL_TOKEN: TUN }, ["--yes"], f); expect(r.status, r.out).toBe(0);
    expect(r.calls).toMatch(/rm -sf caddy/); expect(r.calls).not.toMatch(/rm -sf cloudflared/); expect(r.calls).toContain("up -d --build");
    expect(r.calls.indexOf("rm -sf caddy")).toBeLessThan(r.calls.indexOf("up -d --build"));
  });
  it("--update moves an older caddy install onto the internal network, and waits for the editor through Compose", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); writeFileSync(f, readFileSync(f, "utf8").replace(/^COMPOSE_FILE=.*\n/m, "")); expect(parseEnv(f).COMPOSE_FILE).toBeUndefined();
    const r = stubbed({}, ["--update"], f); expect(r.status, r.out).toBe(0); expect(parseEnv(f).COMPOSE_FILE).toBe("docker-compose.yml"); expect(r.out).toMatch(/no longer published/);
    expect(r.calls).toMatch(/up -d --build --wait --wait-timeout 120/); expect(r.calls).not.toMatch(/exec -T/); expect(statSync(f).mode & 0o777).toBe(0o600);
    const n = join(tmp(), ".env"); install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747" }, [], n); const q = stubbed({}, ["--update"], n); expect(q.status, q.out).toBe(0); expect(parseEnv(n).COMPOSE_FILE).toBeUndefined(); expect(q.calls).toMatch(/--wait/); expect(q.calls).not.toMatch(/exec -T/);
  });
  it("refuses a Compose older than 2.18, which cannot wait for health", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); const bin = tmp();
    for (const [name, body] of Object.entries({ docker: 'case "$*" in "compose version --short") echo 2.17.3 ;; esac; exit 0', git: "exit 0", curl: "exit 0", getent: "exit 0", ss: "echo State" })) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
    const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--env-file", f], { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME!, GB_VERIFY_TOKEN: "no" } });
    expect(r.status).toBe(1); expect(`${r.stdout}${r.stderr}`).toMatch(/Compose 2\.17\.3 is too old/);
  });
  it("--update needs an existing env file, then pulls and restarts", () => {
    const none = stubbed({}, ["--update"], join(tmp(), ".env")); expect(none.status).toBe(1); expect(none.out).toMatch(/install\.sh first/);
    const f = join(tmp(), ".env"); install(CF, [], f); const r = stubbed({}, ["--update"], f); expect(r.status, r.out).toBe(0); expect(r.calls).toContain("git pull --ff-only"); expect(r.calls).toContain("up -d --build");
  });
  it("a relative --env-file means relative to where you ran the script, not the repo", () => {
    const dir = tmp(); const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--dry-run", "--env-file", "prod.env"], { encoding: "utf8", cwd: dir, env: { PATH: `${QUIET}:${process.env.PATH}`, HOME: process.env.HOME!, GB_VERIFY_TOKEN: "no", ...CF } });
    expect(r.status, r.stderr).toBe(0); expect(existsSync(join(dir, "prod.env"))).toBe(true); expect(existsSync(join(ROOT, "prod.env"))).toBe(false);
  });
  it("env files are kept out of git and out of the Docker image (only .env.example is shipped)", () => {
    for (const f of [".dockerignore", ".gitignore"]) { const t = readFileSync(join(ROOT, f), "utf8").split("\n"); expect(t, f).toContain(".env"); expect(t, f).toContain(".env.*"); expect(t, f).toContain("!.env.example"); }
  });
  it("none mode can listen on all interfaces for a LAN test; the default stays loopback", () => {
    expect(install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747", GB_LAN: "yes" }).env.GB_BIND).toBe("0.0.0.0");
    expect(install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747" }).env.GB_BIND).toBeUndefined();
    expect(install(CF).env.GB_BIND).toBeUndefined();
    if (haveDocker) expect(compose("GB_BIND=0.0.0.0\n").services["ghost-editor"].ports[0].host_ip).toBe("0.0.0.0");
  });
  it("Enter on the Route 53 region takes the shown default; empty or malformed answers are asked again", () => {
    const r = walk(["1", "editor.example.com", "y", "2", "AKIA1", "sec", "", "me@example.com", "", "", ""]); expect(r.status, r.out).toBe(0); expect(r.env.AWS_REGION).toBe("us-east-1");
    const t = walk(["1", "editor.example.com", "y", "1", "", "tok9", "not-an-email", "me@example.com", "", "", ""]); expect(t.status, t.out).toBe(0); expect(t.env).toMatchObject({ DNS_API_TOKEN: "tok9", GB_ACME_EMAIL: "me@example.com" });
  });
  it("caddy and tunnel skip the port-publishing override; none does not, and switching back removes it", () => {
    const f = join(tmp(), ".env"); expect(install(CF, [], f).env.COMPOSE_FILE).toBe("docker-compose.yml");
    expect(install({ GB_MODE: "none" }, [], f).env.COMPOSE_FILE).toBeUndefined();
    expect(install({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: TUN }).env.COMPOSE_FILE).toBe("docker-compose.yml");
    expect(install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747", GB_LAN: "yes" }).env).toMatchObject({ GB_BIND: "0.0.0.0" });
  });
  it("re-run: caddy to none keeps https; none keeps its trust-proxy choice; hand-edited double quotes are read", () => {
    const f = join(tmp(), ".env"); install(CF, [], f);
    expect(install({ GB_MODE: "none" }, [], f).env).toMatchObject({ VESTMENT_PUBLIC_URL: "https://editor.example.com", VESTMENT_SECURE_COOKIES: "1" });
    const g = join(tmp(), ".env"); install({ GB_MODE: "none", GB_DOMAIN: "https://e.example.com", GB_TRUST_PROXY: "1" }, [], g);
    expect(install({ GB_MODE: "none" }, [], g).env.VESTMENT_TRUST_PROXY).toBe("1");
    const h = join(tmp(), ".env"); writeFileSync(h, `COMPOSE_PROFILES="caddy"\nGB_DOMAIN="editor.example.com"\nGB_DNS_PLUGIN="cloudflare"\nGB_ACME_EMAIL="me@example.com"\nDNS_API_TOKEN="tok123"\n`);
    const r = install({ GB_MODE: "caddy" }, [], h); expect(r.status, r.out).toBe(0); expect(r.env).toMatchObject({ GB_DOMAIN: "editor.example.com", DNS_API_TOKEN: "tok123" });
  });
  it("answers in the shell do not override the env file when Compose runs", () => {
    const f = join(tmp(), ".env"); const r = stubbed({ ...CF, GB_DOMAIN: "https://Editor.Example.com/", COMPOSE_PROFILES: "oops" }, ["--yes"], f); expect(r.status, r.out).toBe(0);
    expect(r.calls).toContain("up -d --build"); // the stub cannot see env, so check the script scrubs them:
    expect(readFileSync(join(ROOT, "install.sh"), "utf8")).toMatch(/env (-u [A-Z_]+ )+docker compose|dc\(\)/);
  });
});

describe("install guide", () => {
  it("every screenshot INSTALL.md shows exists, and the guide is linked from the README and DEPLOY.md", () => {
    const guide = readFileSync(join(ROOT, "docs/INSTALL.md"), "utf8"); const imgs = [...guide.matchAll(/\]\((img\/[^)]+)\)/g)].map((m) => m[1]);
    expect(imgs.length).toBeGreaterThanOrEqual(5); for (const i of imgs) expect(existsSync(join(ROOT, "docs", i)), i).toBe(true);
    for (const f of ["README.md", "docs/DEPLOY.md"]) expect(readFileSync(join(ROOT, f), "utf8"), f).toContain("INSTALL.md");
  });
});

// ---- the editor's published port: 4747, or the next free one ----
/** install.sh --yes --dry-run with a stand-in `ss` that reports these ports as listening (and a docker that says which port this install's own editor holds). */
function withPorts(busy: number[], answers: Record<string, string>, file?: string, own = "") {
  const bin = tmp(); const f = file ?? join(tmp(), ".env");
  writeFileSync(join(bin, "ss"), `#!/bin/sh\necho "State Recv-Q Send-Q Local Address:Port Peer Address:Port"\nfor p in ${busy.join(" ")}; do echo "LISTEN 0 4096 0.0.0.0:$p 0.0.0.0:*"; done\n`); chmodSync(join(bin, "ss"), 0o755);
  writeFileSync(join(bin, "docker"), `#!/bin/sh\n[ "$1 $2" = "compose version" ] && exit 0\n[ "$3" = "port" ] || [ "$1" = compose ] && for a in "$@"; do [ "$a" = port ] && { ${own ? `echo "0.0.0.0:${own}"` : "exit 1"}; exit 0; }; done\nexit 0\n`); chmodSync(join(bin, "docker"), 0o755);
  const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--dry-run", "--env-file", f], { encoding: "utf8", cwd: ROOT, env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME!, GB_MODE: "none", GB_DOMAIN: "192.168.1.5", GB_VERIFY_TOKEN: "no", ...answers } });
  return { ...r, out: `${r.stdout}${r.stderr}`, f, env: existsSync(f) ? parseEnv(f) : {} };
}
describe("install.sh port for none mode", () => {
  it("uses 4747 when it is free and writes no GB_PORT", () => {
    const r = withPorts([22, 80], {}); expect(r.status, r.out).toBe(0); expect(r.env.GB_PORT).toBeUndefined(); expect(r.out).not.toMatch(/is in use/);
  });
  it("moves up one port at a time until it finds a free one", () => {
    const a = withPorts([4747], {}); expect(a.status, a.out).toBe(0); expect(a.env.GB_PORT).toBe("4748"); expect(a.out).toMatch(/Port 4747 is in use .* port 4748/);
    expect(withPorts([4747, 4748, 4749], {}).env.GB_PORT).toBe("4750");
    expect(withPorts([4748], {}).env.GB_PORT).toBeUndefined(); // 4747 is free, so a busy 4748 does not matter
  });
  it("starts from GB_PORT when it is given, and refuses a nonsense one by falling back to 4747", () => {
    expect(withPorts([8080], { GB_PORT: "8080" }).env.GB_PORT).toBe("8081"); expect(withPorts([], { GB_PORT: "8080" }).env.GB_PORT).toBe("8080");
    expect(withPorts([], { GB_PORT: "80" }).env.GB_PORT).toBeUndefined(); expect(withPorts([], { GB_PORT: "banana" }).env.GB_PORT).toBeUndefined();
  });
  it("an address that spelled out :4747 follows the editor to its new port", () => {
    const r = withPorts([4747], { GB_DOMAIN: "http://192.168.1.5:4747" }); expect(r.env).toMatchObject({ GB_PORT: "4748", VESTMENT_PUBLIC_URL: "http://192.168.1.5:4748" });
    expect(withPorts([4747], { GB_DOMAIN: "https://editor.example.com" }).env.VESTMENT_PUBLIC_URL).toBe("https://editor.example.com");
  });
  it("a re-run keeps the port its own editor already holds instead of moving again", () => {
    const f = join(tmp(), ".env"); expect(withPorts([4747], {}, f).env.GB_PORT).toBe("4748");
    const again = withPorts([4747, 4748], {}, f, "4748"); expect(again.env.GB_PORT).toBe("4748");           // 4748 is busy, but it is ours
    expect(withPorts([4747, 4748], {}, f).env.GB_PORT).toBe("4749");                                       // busy and not ours: move on
    const dflt = withPorts([4747], {}, join(tmp(), ".env"), "4747"); expect(dflt.env.GB_PORT).toBeUndefined(); // our own editor on 4747 stays on 4747
  });
  it("caddy and tunnel publish nothing, so a busy 4747 is ignored", () => {
    const r = withPorts([4747], CF); expect(r.status, r.out).toBe(0); expect(r.env.GB_PORT).toBeUndefined();
  });
  it("Compose publishes the chosen port on the editor's 4747", () => {
    const one = (env: string) => compose(env).services["ghost-editor"].ports.map((p: any) => `${p.host_ip}:${p.published}->${p.target}`);
    expect(one("GB_PORT=4748\n")).toEqual(["127.0.0.1:4748->4747"]); expect(one("GB_PORT=4750\nGB_BIND=0.0.0.0\n")).toEqual(["0.0.0.0:4750->4747"]); expect(one("")).toEqual(["127.0.0.1:4747->4747"]);
  });
});

// ---- what the installer tells the person installing ----
describe("install.sh messages", () => {
  it("--help explains what the script does and what it does not touch", () => {
    const r = spawnSync("bash", [join(ROOT, "install.sh"), "--help"], { encoding: "utf8" }); expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/never touches your\s+Ghost site/); expect(r.stdout).toMatch(/Docker with the Compose plugin/); expect(r.stdout).toContain("--enable-updater");
  });
  it("shows a summary before writing, with secrets hidden and the port story told per mode", () => {
    const c = install(CF); expect(c.out).toMatch(/What will be set up/); expect(c.out).toMatch(/Reached through\s+Caddy with automatic HTTPS \(DNS provider: cloudflare\)/);
    expect(c.out).toMatch(/Editor port\s+none published: caddy reaches the editor over the private Docker network/); expect(c.out).toMatch(/Secrets\s+DNS credentials saved in the settings file only/); expect(c.out).not.toContain("tok123");
    expect(c.out.indexOf("What will be set up")).toBeLessThan(c.out.indexOf("Wrote "));
    const n = install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5" }); expect(n.out).toMatch(/published on 127\.0\.0\.1:4747 \(this machine only\)/); expect(n.out).toMatch(/not Secure \(plain http/);
    const l = install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5", GB_LAN: "yes" }); expect(l.out).toMatch(/published on 0\.0\.0\.0:4747 \(every network interface: anyone on your network can reach it\)/);
    const t = install({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: TUN }); expect(t.out).toMatch(/Secrets\s+tunnel token/); expect(t.out).not.toContain(TUN);
  });
  it("the interactive run opens with what will happen and numbers its steps", () => {
    const r = walk(["1", "editor.example.com", "y", "1", "tok", "me@example.com", "", "", ""]); expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/It does not touch your Ghost site/); expect(r.out).toMatch(/nothing is written until you confirm/); for (const n of ["Step 1 of 3", "Step 2 of 3", "Step 3 of 3"]) expect(r.out).toContain(n);
    expect(r.out).toMatch(/Caddy proves you own the domain/);
  });
  it("a finished install reports its checks and says what to do next, per mode", () => {
    const f = join(tmp(), ".env"); const r = stubbed(CF, ["--yes"], f); expect(r.status, r.out).toBe(0);
    for (const t of ["Checking this machine", "[ok] Docker", "[ok] the configuration is valid", "Building and starting", "[ok] the editor is up and answering /api/health", "Done. What to do next"]) expect(r.out, t).toContain(t);
    expect(r.out).toMatch(/Open https:\/\/editor\.example\.com and create the owner account/); expect(r.out).toMatch(/recovery code/); expect(r.out).toMatch(/certificate/); expect(r.out).toContain("Integrations -> Add custom integration");
    expect(r.out).toContain("--enable-updater"); expect(r.out).toContain("Administration -> Move install"); expect(r.out).toContain("docker compose logs -f ghost-editor");
    const t = stubbed({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: TUN }, ["--yes"], join(tmp(), ".env")); expect(t.out).toContain("Public hostnames");
    const n = stubbed({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5", GB_LAN: "yes" }, ["--yes"], join(tmp(), ".env")); expect(n.out).toMatch(/Anyone on your network can reach this address over plain http/); expect(n.out).toContain("[ok] port 4747 is available");
  });
  it("--update says what changed, or that nothing did", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); const bin = tmp(); const state = join(bin, "n");
    const stub = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
    stub("git", `case "$1" in rev-parse) n=$(cat "${state}" 2>/dev/null || echo 0); if [ "$SAME" = 1 ]; then echo aaaaaaa1111; else echo $([ "$n" = 0 ] && echo aaaaaaa1111 || echo bbbbbbb2222); echo 1 > "${state}"; fi ;; pull) echo 1 > "${state}" ;; log) echo "bbbbbbb Add the Updates tab"; echo "ccccccc Fix a thing" ;; esac`);
    for (const n of ["docker", "curl", "getent"]) stub(n, "exit 0"); stub("ss", "echo State");
    const run = (extra: Record<string, string>) => spawnSync("bash", [join(ROOT, "install.sh"), "--update", "--env-file", f], { encoding: "utf8", cwd: ROOT, env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME!, GB_VERIFY_TOKEN: "no", ...extra } });
    const a = run({}); const out = `${a.stdout}${a.stderr}`; expect(a.status, out).toBe(0); expect(out).toMatch(/aaaaaaa -> bbbbbbb/); expect(out).toContain("Add the Updates tab"); expect(out).toContain("Fix a thing");
    writeFileSync(state, "0"); const b = run({ SAME: "1" }); expect(`${b.stdout}${b.stderr}`).toMatch(/Already on the newest code \(aaaaaaa\)/);
  });
});

// ---- the Cloudflare token test (against a stand-in Cloudflare API) ----
type Req = { method: string; url: string; auth: string; body: string };
type Behaviour = { verify?: "active" | "account" | "expired"; zones?: string[]; zoneRefused?: boolean; edit?: boolean; perms?: string[] | false; del?: boolean; tokens?: Record<string, Partial<Behaviour>> };
const TID = "aaaabbbbccccddddeeeeffff00001111";
const ZID = "0123456789abcdef0123456789abcdef", RID = "fedcba9876543210fedcba9876543210";
async function mockCloudflare(b: Behaviour) {
  const seen: Req[] = [];
  const server: Server = createServer((rq: IncomingMessage, res) => {
    let body = ""; rq.on("data", (c) => (body += c)); rq.on("end", () => {
      const auth = String(rq.headers.authorization ?? ""); const tok = auth.replace("Bearer ", ""); const o = { verify: "active", zones: ["example.com"], edit: true, del: true, ...b, ...(b.tokens?.[tok] ?? {}) } as Behaviour;
      seen.push({ method: rq.method!, url: rq.url!, auth, body }); const send = (code: number, j: unknown) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(j)); };
      const fail = (code: number, message: string) => send(code, { success: false, errors: [{ code: 10000, message }], result: null });
      if (rq.url === "/user/tokens/verify") return o.verify === "account" ? fail(401, "Invalid API Token") : send(200, { success: true, result: { id: TID, status: o.verify === "expired" ? "expired" : "active", expires_on: "2027-01-01T00:00:00Z" } });
      if (rq.url === `/user/tokens/${TID}`) return o.perms === false ? fail(403, "Unauthorized to access requested resource") : send(200, { success: true, result: { id: TID, name: "my token", policies: [{ effect: "allow", resources: { "com.cloudflare.api.account.zone.*": "*" }, permission_groups: (o.perms ?? ["Zone Read", "DNS Write"]).map((name, i) => ({ id: "g" + i, name })) }] } });
      const z = /^\/zones\?name=([^&]+)/.exec(rq.url!); if (z) { if (o.zoneRefused) return fail(403, "Authentication error"); return send(200, { success: true, result: (o.zones ?? []).includes(decodeURIComponent(z[1])) ? [{ id: ZID, name: decodeURIComponent(z[1]) }] : [] }); }
      if (rq.method === "POST" && rq.url === `/zones/${ZID}/dns_records`) return o.edit ? send(200, { success: true, result: { id: RID } }) : fail(403, "Requires permission \"#dns_records:edit\" to create DNS records");
      if (rq.method === "DELETE" && rq.url === `/zones/${ZID}/dns_records/${RID}`) return o.del ? send(200, { success: true, result: { id: RID } }) : fail(403, "no delete");
      fail(404, "not found " + rq.url);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); const port = (server.address() as any).port;
  return { seen, base: `http://127.0.0.1:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
}
/** Async, because the stand-in API lives in this process. */
function run(args: string[], env: Record<string, string>, input = ""): Promise<{ status: number | null; out: string; file: string }> {
  const file = join(tmp(), ".env");
  return new Promise((resolveRun) => {
    const c = spawn("bash", [join(ROOT, "install.sh"), ...args, "--dry-run", "--env-file", file], { cwd: ROOT, env: { PATH: `${QUIET}:${process.env.PATH}`, HOME: process.env.HOME!, ...env } });
    let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (status) => resolveRun({ status, out, file })); c.stdin.end(input);
  });
}
const cfEnv = (base: string, extra: Record<string, string> = {}) => ({ ...CF, CF_API_BASE: base, ...extra });
const withCf = async (b: Behaviour, fn: (m: Awaited<ReturnType<typeof mockCloudflare>>) => Promise<void>) => { const m = await mockCloudflare(b); try { await fn(m); } finally { await m.close(); } };

describe("install.sh checks the tunnel token", () => {
  const T = { GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_VERIFY_TOKEN: "yes" };
  it("refuses a Cloudflare API token pasted as the tunnel token, and says what a tunnel token is", () => {
    const r = install({ ...T, GB_TUNNEL_TOKEN: "cfut_" + "a".repeat(48) }); expect(r.status).not.toBe(0);
    expect(r.out).toContain("Cloudflare API token (it starts with cfut_)"); expect(r.out).toContain("starts with eyJ"); expect(r.out).not.toContain("a".repeat(48));
  });
  it("refuses text that is not a tunnel token, unless GB_VERIFY_TOKEN=no", () => {
    expect(install({ ...T, GB_TUNNEL_TOKEN: "not-a-token" }).out).toContain("does not look like a tunnel token");
    expect(install({ ...T, GB_TUNNEL_TOKEN: "not-a-token", GB_VERIFY_TOKEN: "no" }).status).toBe(0);
  });
  it("keeps base64 padding and accepts the whole 'cloudflared service install <token>' line", () => {
    const padded = Buffer.from('{"a":"x","t":"y","s":"zz"}').toString("base64"); expect(padded).toMatch(/=$/);
    expect(install({ ...T, GB_TUNNEL_TOKEN: padded }).env.TUNNEL_TOKEN).toBe(padded);
    expect(install({ ...T, GB_TUNNEL_TOKEN: `sudo cloudflared service install ${TUN}` }).env.TUNNEL_TOKEN).toBe(TUN);
  });
  it("interactive: a wrong token is explained and asked for again", () => {
    const t = walk(["2", "editor.example.com", "y", "cfut_" + "b".repeat(48), TUN, "", "", ""], undefined, [], { GB_VERIFY_TOKEN: "yes" }); expect(t.status, t.out).toBe(0);
    expect(t.out).toContain("[x] that is a Cloudflare API token"); expect(t.env.TUNNEL_TOKEN).toBe(TUN);
  });
});

describe("install.sh tests the Cloudflare token", () => {
  it("passes a token that is active, sees the zone (from the domain's parent) and can edit DNS, and cleans up after itself", () => withCf({}, async (m) => {
    const r = await run(["--yes"], cfEnv(m.base)); expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("[ok] the token is active (expires 2027-01-01)"); expect(r.out).toContain("[ok] it can read the zone example.com"); expect(r.out).toContain("[ok] it can edit DNS records");
    expect(m.seen.map((x) => `${x.method} ${x.url}`)).toEqual(["GET /user/tokens/verify", `GET /user/tokens/${TID}`, "GET /zones?name=editor.example.com&status=active", "GET /zones?name=example.com&status=active", `POST /zones/${ZID}/dns_records`, `DELETE /zones/${ZID}/dns_records/${RID}`]);
    expect(JSON.parse(m.seen[4].body)).toMatchObject({ type: "TXT", name: "_vestment-token-check.editor.example.com" }); expect(m.seen.every((x) => x.auth === "Bearer tok123")).toBe(true);
    expect(r.out).not.toContain("tok123"); expect(readFileSync(r.file, "utf8")).toContain("DNS_API_TOKEN='tok123'");
  }));
  it("cleans a messily pasted token (quotes, Bearer prefix, spaces) before testing and saving it", () => withCf({}, async (m) => {
    const r = await run(["--yes"], cfEnv(m.base, { GB_DNS_TOKEN: ' "Bearer tok123" ' })); expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("removed stray characters"); expect(m.seen.every((x) => x.auth === "Bearer tok123")).toBe(true); expect(readFileSync(r.file, "utf8")).toContain("DNS_API_TOKEN='tok123'");
  }));
  it("lists the permissions the token was granted, and warns about a missing one", async () => {
    await withCf({}, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toContain("[i] permissions on this token:"); expect(r.out).toContain("- Zone Read"); expect(r.out).toContain("- DNS Write"); expect(r.out).not.toContain("no DNS edit permission"); });
    await withCf({ perms: ["Zone Read"] }, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toContain("[!] no DNS edit permission is listed"); });
    await withCf({ perms: false }, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toContain("cannot list its own permissions"); expect(r.out).toContain("[ok] it can edit DNS records"); });
  });
  it("copes with an account-owned token that the user-token endpoint will not verify", () => withCf({ verify: "account" }, async (m) => {
    const r = await run(["--yes"], cfEnv(m.base)); expect(r.status, r.out).toBe(0); expect(r.out).toMatch(/\[-\] Cloudflare would not verify it as a user token/); expect(r.out).toContain("[ok] it can edit DNS records");
  }));
  it("says so when the token is expired", () => withCf({ verify: "expired" }, async (m) => {
    const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toMatch(/\[x\] the token is not active: expired/); expect(m.seen.some((x) => x.method === "POST")).toBe(false);
  }));
  it("names the missing permission or zone, warns in --yes, and stops only in strict mode", async () => {
    await withCf({ zones: ["other.org"] }, async (m) => {
      const r = await run(["--yes"], cfEnv(m.base)); expect(r.status, r.out).toBe(0); expect(r.out).toMatch(/\[x\] the token cannot see a Cloudflare zone for editor\.example\.com/); expect(r.out).toMatch(/WARNING: continuing, but Caddy will not get a certificate/);
      expect(m.seen.some((x) => x.method === "POST")).toBe(false); const strict = await run(["--yes"], cfEnv(m.base, { GB_VERIFY_TOKEN: "strict" })); expect(strict.status).toBe(1); expect(strict.out).toMatch(/cannot do what Caddy needs/); expect(existsSync(strict.file)).toBe(false);
    });
    await withCf({ zoneRefused: true }, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toMatch(/\[x\] Cloudflare refused the token \(Authentication error\); it sent 6 characters ending \.\.\.k123\. .*It needs Zone -> Zone -> Read/); });
    await withCf({ edit: false }, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toContain("[ok] it can read the zone example.com"); expect(r.out).toMatch(/\[x\] it cannot edit DNS records on example\.com .*Zone -> DNS -> Edit/); expect(m.seen.some((x) => x.method === "DELETE")).toBe(false); });
    await withCf({ del: false }, async (m) => { const r = await run(["--yes"], cfEnv(m.base)); expect(r.out).toMatch(/\[!\] it created the test record but could not delete it: remove _vestment-token-check\.editor\.example\.com/); });
  });
  it("does not fail the install when Cloudflare cannot be reached", async () => {
    const r = await run(["--yes"], cfEnv("http://127.0.0.1:9")); expect(r.status, r.out).toBe(0); expect(r.out).toMatch(/\[\?\] could not reach Cloudflare/); expect(r.out).not.toMatch(/WARNING: continuing/);
  });
  it("GB_VERIFY_TOKEN=no skips it, and other DNS providers and the tunnel make no Cloudflare call", () => withCf({}, async (m) => {
    expect((await run(["--yes"], cfEnv(m.base, { GB_VERIFY_TOKEN: "no" }))).status).toBe(0);
    const doc = await run(["--yes"], cfEnv(m.base, { GB_DNS_PROVIDER: "digitalocean" })); expect(doc.status, doc.out).toBe(0);
    const t = await run(["--yes"], { GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: TUN, CF_API_BASE: m.base }); expect(t.status, t.out).toBe(0);
    expect(m.seen).toEqual([]);
  }));
  it("interactive: a token that is not enough offers retry, continue or stop", async () => {
    const lines = (tokens: string[], act: string[]) => ["1", "editor.example.com", "y", "1", tokens[0], ...act, ...tokens.slice(1), "me@example.com", "", "", "", ""].join("\n") + "\n";
    await withCf({ tokens: { badtoken: { edit: false } } }, async (m) => {
      const retry = await run([], { CF_API_BASE: m.base }, lines(["badtoken", "goodtoken"], ["retry"])); expect(retry.status, retry.out).toBe(0);
      expect(retry.out).toMatch(/This token is not enough for Caddy/); expect(readFileSync(retry.file, "utf8")).toContain("DNS_API_TOKEN='goodtoken'"); expect(new Set(m.seen.map((x) => x.auth))).toEqual(new Set(["Bearer badtoken", "Bearer goodtoken"]));
      const cont = await run([], { CF_API_BASE: m.base }, lines(["badtoken"], ["continue"])); expect(cont.status, cont.out).toBe(0); expect(readFileSync(cont.file, "utf8")).toContain("DNS_API_TOKEN='badtoken'");
      const stop = await run([], { CF_API_BASE: m.base }, lines(["badtoken"], ["stop"])); expect(stop.status).toBe(1); expect(stop.out).toMatch(/nothing was written/); expect(existsSync(stop.file)).toBe(false);
    });
  });
});
