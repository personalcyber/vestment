import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const haveDocker = spawnSync("docker", ["compose", "version"]).status === 0;
const tmp = () => mkdtempSync(join(tmpdir(), "gb-install-"));

/** `docker compose config --format json` for an env file, with the profile(s) set through the file. */
function compose(env: string): any {
  const d = tmp(); const f = join(d, ".env"); writeFileSync(f, env);
  const r = spawnSync("docker", ["compose", "--env-file", f, "-f", join(ROOT, "docker-compose.yml"), "config", "--format", "json"], { encoding: "utf8", env: { PATH: process.env.PATH!, HOME: process.env.HOME! } });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

describe.skipIf(!haveDocker)("docker-compose profiles", () => {
  it("defaults to only the editor, with safe local defaults", () => {
    const c = compose("");
    expect(Object.keys(c.services)).toEqual(["ghost-editor"]);
    const e = c.services["ghost-editor"].environment;
    expect(e.GHOSTBUILDER_PUBLIC_URL).toBe("http://localhost:4747"); expect(e.GHOSTBUILDER_SECURE_COOKIES).toBe("0"); expect(e.GHOSTBUILDER_TRUST_PROXY).toBe("0");
  });
  it("the caddy profile adds Caddy on 80/443 and keeps the editor on loopback", () => {
    const c = compose("COMPOSE_PROFILES=caddy\nGB_DOMAIN=editor.example.com\nGB_DNS_PLUGIN=cloudflare\n");
    expect(Object.keys(c.services).sort()).toEqual(["caddy", "ghost-editor"]);
    expect(c.services.caddy.ports.map((p: any) => `${p.published}/${p.protocol}`).sort()).toEqual(["443/tcp", "443/udp", "80/tcp"]);
    expect(c.services.caddy.build.args.DNS_PLUGIN).toBe("cloudflare");
    expect(c.services["ghost-editor"].ports.every((p: any) => p.host_ip === "127.0.0.1")).toBe(true);
  });
  it("the tunnel profile adds cloudflared with no published ports", () => {
    const c = compose("COMPOSE_PROFILES=tunnel\nTUNNEL_TOKEN=abc\n");
    expect(Object.keys(c.services).sort()).toEqual(["cloudflared", "ghost-editor"]);
    expect(c.services.cloudflared.ports ?? []).toEqual([]); expect(c.services.cloudflared.environment.TUNNEL_TOKEN).toBe("abc");
  });
  it("settings come from the env file", () => {
    const e = compose("GHOSTBUILDER_PUBLIC_URL='https://e.example.com'\nGHOSTBUILDER_SECURE_COOKIES=1\nGHOSTBUILDER_TRUST_PROXY=1\n").services["ghost-editor"].environment;
    expect(e.GHOSTBUILDER_PUBLIC_URL).toBe("https://e.example.com"); expect(e.GHOSTBUILDER_SECURE_COOKIES).toBe("1"); expect(e.GHOSTBUILDER_TRUST_PROXY).toBe("1");
  });
});
