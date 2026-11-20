# Guided install script (HTTPS via Caddy or a Cloudflare tunnel) — short design

Status: awaiting approval. Size: a small project (one script, one image, compose changes, docs, tests).

## Intent and why
An administrator on a VPS or a home server behind a router clones the repo and runs `./install.sh`. The script asks questions, writes `.env`, and starts GhostBuilder with HTTPS working. Nobody edits `.env`, `docker-compose.yml` or a Caddyfile by hand. Today `docs/DEPLOY.md` only shows a manual Caddy snippet, and the compose file hardcodes `GHOSTBUILDER_PUBLIC_URL`, `SECURE_COOKIES` and `TRUST_PROXY`.

## Goals
- One interactive, re-runnable `install.sh` at the repo root; `.env` is its output (it is already git-ignored).
- Three HTTPS modes: **caddy** (certificate verified through DNS), **tunnel** (Cloudflare), **none** (the admin already runs a proxy, or is testing on a LAN).
- Caddy DNS providers: Cloudflare, Route 53, DigitalOcean, Namecheap.
- A non-interactive mode (`--yes` with values from the environment or flags) so the script can be tested and automated.
- Ends by waiting for `/api/health` and printing the URL, the first-run steps (create the owner account, save the recovery code) and the backup path.

## Non-goals / anti-goals
- No editing of compose files by the script; no changes to how the app itself runs.
- No writing the encryption key to `.env`: `GHOSTBUILDER_KEK` stays generated in the data volume (back it up with `/data`).
- Not a Ghost installer. No automatic DNS records, router port forwarding or Cloudflare dashboard changes.
- Failure to avoid: a script that leaves secrets in shell history or world-readable files, or that re-runs and silently overwrites a working `.env`.

## Constraints
- Docker Engine with the Compose plugin is required; the script checks and stops with a clear message if missing. Bash only (no other runtime).
- The existing dev override (`/home/johntheadmin/ghost-dev/compose.editor.yml`) must keep working: compose uses `${VAR:-default}` so an override still wins.
- Themes deployed to Ghost send form, waitlist and 404 posts from visitors' browsers to the editor's public address, so the editor must be reachable from the internet (forwarded port 443 or the tunnel). The script asks, and warns if the answer is no.

## Approaches considered
- Caddy plugin: **(A) custom image built by xcaddy from the repo, chosen**; (B) download a pre-built binary from Caddy's download service (outside dependency, unpinned); (C) host-installed Caddy (breaks the all-Docker model).
- Tunnel: **(A) token-based remote tunnel, chosen** (non-interactive; the one dashboard step is printed as a checklist); (B) locally managed tunnel (needs a browser login mid-script).
- Wiring: **compose profiles `caddy` and `tunnel` in the existing compose file, chosen**; a generated override file or separate compose files would be more to keep in sync.

## Design
**Files**
- `install.sh` — the walkthrough (prompts, validation, writes `.env` with mode 600, runs `docker compose --profile <mode> up -d --build`, health check).
- `deploy/caddy/Dockerfile` — `xcaddy build --with github.com/caddy-dns/${DNS_PLUGIN}`; `deploy/caddy/Caddyfile` — site block using `{$GB_DOMAIN}`, `tls { dns <provider> {env.DNS_API_TOKEN} }`, `reverse_proxy ghost-editor:4747`.
- `docker-compose.yml` — `ghost-editor` reads `${GHOSTBUILDER_PUBLIC_URL}`, `${GHOSTBUILDER_SECURE_COOKIES}`, `${GHOSTBUILDER_TRUST_PROXY}`, optional AI/PSI keys. Service `caddy` (profile `caddy`: ports 80/443, volumes for certs and config) and `cloudflared` (profile `tunnel`: `tunnel run` with `TUNNEL_TOKEN`). In caddy/tunnel modes the editor's own port stays on loopback only.
- `.env.example`, `docs/DEPLOY.md` (new "Guided install" section first, manual setup kept), README quick start, `docs/SPEC.md` entry.

**Questions, in order:** public address (domain) → who reaches it (internet / LAN only) → HTTPS mode → caddy: DNS provider, API token (hidden input; provider-specific extras such as Route 53 region and key id, Namecheap API user) and ACME email; tunnel: token and a printed checklist (route the hostname to `http://ghost-editor:4747`) → optional: AI endpoint and model, PageSpeed key.

**Behaviour:** re-running reads the existing `.env` for defaults (secrets shown masked) and asks before overwriting; mode caddy/tunnel sets `SECURE_COOKIES=1` and `TRUST_PROXY=1`, mode none sets `TRUST_PROXY=0`, and `SECURE_COOKIES` follows whether the address is https. Checks: Docker present, domain resolves (warn only), ports 80/443 free for caddy, `docker compose config` validates before starting. Upgrade path: re-run, or `./install.sh --update` (pull, rebuild, restart).

**Tests:** a bats-free shell test run from vitest: `--yes` runs with a temp directory and `--dry-run` asserting the `.env` content per mode and `docker compose config` output for each profile; ShellCheck if available. The Caddy image build is exercised once manually (needs network); results recorded in `docs/NFR-AUDIT.md`.

## Left to the builder
Exact prompt wording, colour and layout of the terminal output, the per-provider extra variable names (check each caddy-dns plugin's README), pinned image versions for Caddy and cloudflared.
