import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const haveDocker = spawnSync("docker", ["compose", "version"]).status === 0;
const tmp = () => mkdtempSync(join(tmpdir(), "gb-install-"));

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
  const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--dry-run", "--env-file", f, ...extra], { encoding: "utf8", cwd: ROOT, env: { PATH: process.env.PATH!, HOME: process.env.HOME!, ...answers } });
  return { ...r, out: `${r.stdout}${r.stderr}`, f, env: existsSync(f) ? parseEnv(f) : {} };
}
const CF = { GB_MODE: "caddy", GB_DOMAIN: "editor.example.com", GB_DNS_PROVIDER: "cloudflare", GB_DNS_TOKEN: "tok123", GB_ACME_EMAIL: "me@example.com" };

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
    const r = install({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: "eyJabc" }); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", VESTMENT_PUBLIC_URL: "https://editor.example.com", VESTMENT_SECURE_COOKIES: "1", VESTMENT_TRUST_PROXY: "1", TUNNEL_TOKEN: "eyJabc" });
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
function walk(lines: string[], file?: string, extra: string[] = []) {
  const f = file ?? join(tmp(), ".env");
  const r = spawnSync("bash", [join(ROOT, "install.sh"), "--dry-run", "--env-file", f, ...extra], { encoding: "utf8", cwd: ROOT, input: lines.join("\n") + (lines.length ? "\n" : ""), env: { PATH: process.env.PATH!, HOME: process.env.HOME! } });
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
    const t = walk(["2", "editor.example.com", "y", "eyJtok", "", "", ""]); expect(t.status, t.out).toBe(0); expect(t.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", TUNNEL_TOKEN: "eyJtok" });
    const n = walk(["3", "192.168.1.5:4747", "n", "n", "n", "", "", ""]); expect(n.status, n.out).toBe(0); expect(n.env).toMatchObject({ COMPOSE_PROFILES: "", VESTMENT_SECURE_COOKIES: "0", VESTMENT_TRUST_PROXY: "0" }); expect(n.out).toMatch(/forms/i);
  });
  it("a re-run offers existing values, keeps secrets on empty input, and keeps unrelated keys", () => {
    const f = join(tmp(), ".env"); expect(install(CF, [], f).status).toBe(0); writeFileSync(f, readFileSync(f, "utf8") + "FOO='bar'\n");
    const w = walk(["", "", "", "", "", "", "", "", "", ""], f); expect(w.status, w.out).toBe(0);
    expect(w.env).toMatchObject({ DNS_API_TOKEN: "tok123", GB_DOMAIN: "editor.example.com", FOO: "bar" }); expect(w.out).not.toContain("tok123");
  });
  it("switching caddy to tunnel drops the stale Caddy keys", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); writeFileSync(f, readFileSync(f, "utf8") + "FOO='bar'\n");
    const r = install({ GB_MODE: "tunnel", GB_TUNNEL_TOKEN: "eyJ" }, [], f); expect(r.status, r.out).toBe(0);
    expect(r.env).toMatchObject({ COMPOSE_PROFILES: "tunnel", TUNNEL_TOKEN: "eyJ", GB_DOMAIN: "editor.example.com", FOO: "bar" });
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
  for (const [name, body] of Object.entries({ docker: 'echo "docker $*" >> "$STUB_LOG"; [ "$1 $2" = "compose ps" ] && exit 0; exit 0', git: 'echo "git $*" >> "$STUB_LOG"', curl: "exit 0", getent: "exit 0" })) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
  const r = spawnSync("bash", [join(ROOT, "install.sh"), ...args, "--env-file", file], { encoding: "utf8", cwd, env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME!, STUB_LOG: log, ...answers } });
  return { ...r, out: `${r.stdout}${r.stderr}`, calls: existsSync(log) ? readFileSync(log, "utf8") : "", env: existsSync(file) ? parseEnv(file) : {} };
}

describe("install.sh start-up path and re-runs", () => {
  it("switching caddy to tunnel stops the old Caddy, then starts the stack", () => {
    const f = join(tmp(), ".env"); install(CF, [], f);
    const r = stubbed({ GB_MODE: "tunnel", GB_TUNNEL_TOKEN: "eyJ" }, ["--yes"], f); expect(r.status, r.out).toBe(0);
    expect(r.calls).toMatch(/rm -sf caddy/); expect(r.calls).not.toMatch(/rm -sf cloudflared/); expect(r.calls).toContain("up -d --build");
    expect(r.calls.indexOf("rm -sf caddy")).toBeLessThan(r.calls.indexOf("up -d --build"));
  });
  it("--update moves an older caddy install onto the internal network, and checks health from inside the container", () => {
    const f = join(tmp(), ".env"); install(CF, [], f); writeFileSync(f, readFileSync(f, "utf8").replace(/^COMPOSE_FILE=.*\n/m, "")); expect(parseEnv(f).COMPOSE_FILE).toBeUndefined();
    const r = stubbed({}, ["--update"], f); expect(r.status, r.out).toBe(0); expect(parseEnv(f).COMPOSE_FILE).toBe("docker-compose.yml"); expect(r.out).toMatch(/no longer published/);
    expect(r.calls).toMatch(/exec -T ghost-editor node -e/); expect(statSync(f).mode & 0o777).toBe(0o600);
    const n = join(tmp(), ".env"); install({ GB_MODE: "none", GB_DOMAIN: "192.168.1.5:4747" }, [], n); const q = stubbed({}, ["--update"], n); expect(q.status, q.out).toBe(0); expect(parseEnv(n).COMPOSE_FILE).toBeUndefined(); expect(q.calls).not.toMatch(/exec -T/);
  });
  it("--update needs an existing env file, then pulls and restarts", () => {
    const none = stubbed({}, ["--update"], join(tmp(), ".env")); expect(none.status).toBe(1); expect(none.out).toMatch(/install\.sh first/);
    const f = join(tmp(), ".env"); install(CF, [], f); const r = stubbed({}, ["--update"], f); expect(r.status, r.out).toBe(0); expect(r.calls).toContain("git pull --ff-only"); expect(r.calls).toContain("up -d --build");
  });
  it("a relative --env-file means relative to where you ran the script, not the repo", () => {
    const dir = tmp(); const r = spawnSync("bash", [join(ROOT, "install.sh"), "--yes", "--dry-run", "--env-file", "prod.env"], { encoding: "utf8", cwd: dir, env: { PATH: process.env.PATH!, HOME: process.env.HOME!, ...CF } });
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
    expect(install({ GB_MODE: "tunnel", GB_DOMAIN: "editor.example.com", GB_TUNNEL_TOKEN: "eyJabc" }).env.COMPOSE_FILE).toBe("docker-compose.yml");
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
