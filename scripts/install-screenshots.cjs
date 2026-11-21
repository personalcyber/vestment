// Regenerates the installer screenshots in docs/img (27-30) used by docs/INSTALL.md.
// It runs the REAL install.sh in a pseudo-terminal (so the prompts, hidden token entry and typed answers look as they do on a server) and
// draws the transcript as a terminal window. Only docker, git, curl and getent are stand-ins (so nothing is started and no network is needed).
//   NODE_PATH=/opt/node-tools/node_modules node scripts/install-screenshots.cjs
const { chromium } = require("playwright"); const { spawnSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const ROOT = path.join(__dirname, ".."); const OUT = path.join(ROOT, "docs", "img");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-inst-shots-")); const bin = path.join(tmp, "bin"); fs.mkdirSync(bin);
for (const [n, body] of Object.entries({ docker: "exit 0", git: "exit 0", curl: "exit 0", getent: "exit 0" })) { fs.writeFileSync(path.join(bin, n), `#!/bin/sh\n${body}\n`); fs.chmodSync(path.join(bin, n), 0o755); }

/** Run install.sh in a pty, typing `answers` one at a time (hidden prompts echo nothing, like a real terminal). */
function session(answers, envFile) {
  const feeder = `for a in ${answers.map((a) => `'${a}'`).join(" ")}; do sleep 0.5; printf '%s\\n' "$a"; done; sleep 1`;
  const r = spawnSync("bash", ["-c", `( ${feeder} ) | script -qfc "bash ${ROOT}/install.sh --env-file ${envFile}" /dev/null`], { encoding: "utf8", cwd: ROOT, env: { ...process.env, GB_VERIFY_TOKEN: "no", PATH: `${bin}:${process.env.PATH}`, TERM: "dumb" } });
  return r.stdout.split(envFile).join("/home/admin/vestment/.env").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").replace(/^(.*)$/m, "$1");
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const paint = (t) => esc(t).replace(/^(WARNING:.*)$/gm, '<span class="w">$1</span>').replace(/^(ERROR:.*)$/gm, '<span class="e">$1</span>').replace(/^(\$ .*)$/gm, '<span class="c">$1</span>');
const page = (title, text) => `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#e9ecf1;padding:28px;font:14px/1.5 "DejaVu Sans Mono",monospace}.win{width:880px;border-radius:10px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.25)}.bar{background:#2b2f3a;color:#aab;padding:9px 14px;font-size:12px;display:flex;gap:7px;align-items:center}.bar i{width:11px;height:11px;border-radius:50%;display:inline-block}.bar span{margin-inline-start:10px}pre{margin:0;padding:16px 18px;background:#14161c;color:#d8dde8;white-space:pre-wrap;word-break:break-word}.c{color:#9ece6a}.w{color:#e0af68}.e{color:#f7768e}</style><div class=win><div class=bar><i style=background:#f7768e></i><i style=background:#e0af68></i><i style=background:#9ece6a></i><span>${title}</span></div><pre>${paint(text)}</pre></div>`;

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 940, height: 600 }, deviceScaleFactor: 1 });
  const shot = async (name, title, text) => { await p.setContent(page(title, text)); await p.locator(".win").screenshot({ path: path.join(OUT, name + ".png") }); console.log("shot", name); };
  const user = "admin@server: ~/vestment";
  // Caddy + Cloudflare DNS
  const caddyEnv = path.join(tmp, "caddy.env");
  const c = session(["1", "editor.example.com", "y", "1", "cf-demo-token-0000", "admin@example.com", "", "", ""], caddyEnv);
  const cut = c.indexOf("Wrote "); const q = c.slice(0, cut).trimEnd(); const started = c.slice(cut).trimEnd();
  await shot("27-install-questions", user, `$ ./install.sh\n${q}`);
  await shot("28-install-started", user, `${started}`);
  // the env file, secrets masked, with its permissions
  const ls = spawnSync("ls", ["-l", caddyEnv], { encoding: "utf8" }).stdout.replace(caddyEnv, ".env").replace(/^(\S+)\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\w+\s+\d+\s+[\d:]+)/, "$1 $2 $3");
  const env = fs.readFileSync(caddyEnv, "utf8").replace(/^((?:\w*(?:TOKEN|SECRET|KEY)\w*)=)'.*'$/gm, "$1'********'");
  await shot("29-install-env-file", user, `$ ls -l .env\n${ls}$ cat .env\n${env}`);
  // Cloudflare tunnel
  const t = session(["2", "editor.example.com", "y", "eyJ-demo-tunnel-token", "", "", ""], path.join(tmp, "tun.env"));
  await shot("30-install-tunnel", user, `$ ./install.sh\n${t.trimEnd()}`);
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
})();
