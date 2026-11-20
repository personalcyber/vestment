# Guided Install Script Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `./install.sh` walks an administrator through setup, writes `.env`, and starts GhostBuilder with HTTPS via Caddy (DNS verification), a Cloudflare tunnel, or neither.

**Architecture:** `docker-compose.yml` reads every setting from `.env` (`${VAR:-default}`) and gains two profiles, `caddy` (custom xcaddy image) and `tunnel` (cloudflared). `install.sh` is plain bash: prompts (or `GB_*` env vars with `--yes`) → validated `.env` (mode 600) → `docker compose up -d --build` → health check. `COMPOSE_PROFILES` lives in `.env`, so plain `docker compose up -d` keeps working afterwards.

**Tech Stack:** bash, Docker Compose v2, Caddy + xcaddy + `caddy-dns/*` plugins, `cloudflare/cloudflared`, vitest (spawns bash) for tests.

**Spec:** `docs/superpowers/specs/2026-11-20-install-script-design.md`

## Global Constraints
- Docker Engine with the Compose plugin required; bash only, no other runtime.
- `.env` is git-ignored, mode 600; `GHOSTBUILDER_KEK` is never written to it.
- Caddy DNS providers: cloudflare, route53, digitalocean, namecheap. Modes: `caddy`, `tunnel`, `none`.
- The dev override `/home/johntheadmin/ghost-dev/compose.editor.yml` must keep working (its env values override compose defaults).
- In caddy/tunnel modes the editor's own port stays on `127.0.0.1` only.
- Visitors' browsers post forms/waitlist/404 reports to the public URL: the script warns when the editor will not be internet-reachable.
- Secrets are never echoed (hidden prompts) and never logged.

## Interface shared by all tasks
`install.sh [--yes] [--dry-run] [--env-file PATH] [--update]`
- `--yes`: no prompts; answers come from env vars `GB_DOMAIN`, `GB_MODE` (caddy|tunnel|none), `GB_INTERNET` (yes|no), `GB_DNS_PROVIDER`, `GB_DNS_TOKEN`, `GB_AWS_ACCESS_KEY_ID`, `GB_AWS_SECRET_ACCESS_KEY`, `GB_AWS_REGION`, `GB_NAMECHEAP_USER`, `GB_ACME_EMAIL`, `GB_TUNNEL_TOKEN`, `GB_OLLAMA_URL`, `GB_OLLAMA_MODEL`, `GB_PSI_KEY`. Missing required answer → exit 2 naming it.
- `--dry-run`: writes the env file, prints the `docker compose` command it would run, runs nothing else (no Docker needed).
- `--env-file PATH` (default `./.env`). `--update`: `git pull --ff-only`, then rebuild and restart.
- `.env` keys written: `COMPOSE_PROFILES`, `GHOSTBUILDER_PUBLIC_URL`, `GHOSTBUILDER_SECURE_COOKIES`, `GHOSTBUILDER_TRUST_PROXY`, `GB_DOMAIN`, `GB_DNS_PLUGIN`, `GB_ACME_EMAIL`, `DNS_API_TOKEN`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `NAMECHEAP_USER`, `TUNNEL_TOKEN`, `OLLAMA_URL`, `OLLAMA_MODEL`, `GHOSTBUILDER_PSI_KEY` (only keys relevant to the chosen mode). Values are single-quoted so `$` and `#` survive Compose's parser; a value containing `'` is refused.
- Exit codes: 0 ok, 1 runtime failure, 2 bad input.

## Review Focus
1. Domain typed as `https://Editor.Example.com/` → normalised to `editor.example.com`; a path or port in it is refused (test in Task 2).
2. Token with `$`, `#`, spaces or `"` round-trips through `.env` and `docker compose config` unchanged; one with `'` is refused (Task 2).
3. Re-running keeps unrelated keys and existing secrets unless changed; switching caddy→tunnel removes the stale DNS token and `COMPOSE_PROFILES=caddy` (Task 3).
4. `.env` is mode 600 even when the file already existed with looser permissions (Task 2).
5. Mode `none` with an `http://` LAN address never sets Secure cookies (the login would break); mode caddy/tunnel always does (Task 2).

---

### Task 1: Compose profiles and Caddy image
**Files:**
- Modify: `docker-compose.yml`
- Create: `deploy/caddy/Dockerfile`, `deploy/caddy/Caddyfile`, `deploy/caddy/dns/{cloudflare,route53,digitalocean,namecheap}.caddy`, `.env.example`
- Test: `apps/server/test/install.test.ts` (compose section)

**Interfaces:** Produces the env keys listed above and service names `ghost-editor`, `caddy`, `cloudflared`.

- [ ] **Step 1: Write failing tests** in `install.test.ts` (skip the block if `docker compose version` fails): `docker compose --env-file <tmp> config` with `COMPOSE_PROFILES=` unset lists only `ghost-editor`; with `caddy` lists `caddy` with ports 80 and 443 and the editor port bound to `127.0.0.1`; with `tunnel` lists `cloudflared` with no published ports; `GHOSTBUILDER_PUBLIC_URL`/`SECURE_COOKIES`/`TRUST_PROXY` from the env file appear in the editor's environment; unset they default to `http://localhost:4747`, `0` and `0`.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/install.test.ts` → FAIL.
- [ ] **Step 3: Edit `docker-compose.yml`**: replace hardcoded values with `${GHOSTBUILDER_PUBLIC_URL:-http://localhost:4747}`, `${GHOSTBUILDER_SECURE_COOKIES:-0}`, `${GHOSTBUILDER_TRUST_PROXY:-0}`, pass through `OLLAMA_URL`, `OLLAMA_MODEL`, `GHOSTBUILDER_PSI_KEY` only when set (`${VAR:-}` form, empty means app default). Add `caddy` (profile `caddy`; `build: deploy/caddy` with `args: DNS_PLUGIN: ${GB_DNS_PLUGIN}`; ports `80:80`, `443:443`, `443:443/udp`; volumes `caddy-data`, `caddy-config`; env `GB_DOMAIN`, `GB_DNS_PLUGIN`, `GB_ACME_EMAIL`, `DNS_API_TOKEN`, `AWS_*`, `NAMECHEAP_USER`; `depends_on: ghost-editor`) and `cloudflared` (profile `tunnel`; image `cloudflare/cloudflared` pinned to a current tag; `command: tunnel --no-autoupdate run`; env `TUNNEL_TOKEN`; `depends_on: ghost-editor`). Keep the editor's `127.0.0.1:4747:4747` mapping.
- [ ] **Step 4: Create `deploy/caddy/Dockerfile`**: multi-stage `caddy:<pinned>-builder` → `RUN xcaddy build --with github.com/caddy-dns/${DNS_PLUGIN}` (ARG `DNS_PLUGIN` must be one of the four, enforced by a `case` that fails the build otherwise) → `caddy:<pinned>` with the binary copied in.
- [ ] **Step 5: Create `Caddyfile`**: `{$GB_DOMAIN} { tls { import dns/{$GB_DNS_PLUGIN} } ; encode zstd gzip ; reverse_proxy ghost-editor:4747 }` plus a global `email {$GB_ACME_EMAIL}` block; each `dns/<provider>.caddy` holds that plugin's directive reading its credential from the env var named in the Interfaces list (verify the directive names against each plugin's README; namecheap needs user, api key and endpoint). Dockerfile copies `dns/` to `/etc/caddy/dns/`.
- [ ] **Step 6: Create `.env.example`** (every key above, commented, with a pointer to `./install.sh`).
- [ ] **Step 7: Run tests** → PASS. Also `docker compose -f docker-compose.yml -f /home/johntheadmin/ghost-dev/compose.editor.yml config` still shows the dev override values.
- [ ] **Step 8: Commit** `feat(deploy): compose profiles for Caddy (DNS challenge) and Cloudflare tunnel`.

### Task 2: `install.sh` non-interactive core
**Files:** Create `install.sh` (executable); Test `apps/server/test/install.test.ts`.

**Interfaces:** Produces the CLI above and these bash functions: `norm_domain <str>` (prints host or returns 1), `require_answer <VAR>` (exit 2 naming the var), `set_env <KEY> <VALUE>` / `unset_env <KEY>` (in-memory map), `write_env <path>` (mode 600 via `umask 077` + `chmod`, keys in fixed order, single-quoted).

- [ ] **Step 1: Write failing tests** (spawn `bash install.sh --yes --dry-run --env-file <tmp>/.env` with `GB_*` env, cwd = repo): for each of caddy/cloudflare, caddy/route53 (needs the three AWS vars), caddy/digitalocean, caddy/namecheap, tunnel, none — assert the exact resulting key set and values, including `COMPOSE_PROFILES`, `GHOSTBUILDER_PUBLIC_URL=https://editor.example.com`, `SECURE_COOKIES`/`TRUST_PROXY` (caddy/tunnel: `1`/`1`; none with `http://192.168.1.5:4747`-style address: `0`/`0`); dry-run output contains the command `docker compose up -d --build` (profiles come from `COMPOSE_PROFILES` in `.env`, not a flag); plus one test per Review Focus 1, 2, 4, 5 and: missing `GB_DNS_TOKEN` exits 2 and names it, unknown provider exits 2, `GB_INTERNET=no` prints a warning mentioning forms.
- [ ] **Step 2: Run** → FAIL (no script).
- [ ] **Step 3: Implement** the functions and argument parsing. `norm_domain` lower-cases, strips `scheme://` and a trailing `/`, rejects anything left containing `/`, `:` (except in `none` mode, where `host:port` is allowed and the public URL keeps `http://`), spaces or non-hostname characters. `GHOSTBUILDER_PUBLIC_URL` = `https://<domain>` for caddy/tunnel, `http(s)://<value>` as given for none. Values containing `'` or newlines → exit 2.
- [ ] **Step 4: Run tests** → PASS; run `shellcheck install.sh` if installed (record if not).
- [ ] **Step 5: Commit** `feat(deploy): install.sh non-interactive core`.

### Task 3: Interactive prompts, re-run behaviour, checks, start-up
**Files:** Modify `install.sh`; Test `apps/server/test/install.test.ts`.

**Interfaces:** Consumes Task 2 functions. Produces `ask <VAR> <prompt> [default]`, `ask_secret <VAR> <prompt>` (reads with `read -rs`, newline after), `load_env <path>` (reads existing `.env` into the map for defaults), `preflight` (Docker + Compose present, `docker compose config -q` passes, ports 80/443 free in caddy mode, domain resolves → warn only), `wait_health <url> <seconds>`.

- [ ] **Step 1: Write failing tests** feeding answers on stdin (use `script`-free approach: the script reads from `/dev/stdin` when not a TTY): full caddy/cloudflare walkthrough yields the same `.env` as the `--yes` run; Review Focus 3 (re-run with an existing `.env` containing an unrelated key `FOO='bar'` and a secret keeps both, switching mode removes stale keys); declining "overwrite?" leaves the file byte-identical; empty answers take the shown defaults (existing values; secrets shown as `****` and kept on empty input); EOF mid-prompt exits 1 without writing a partial file (write goes to `.env.tmp` then `mv`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** prompts in the spec's order (domain → internet-reachable? → mode → provider/token(s)/email or tunnel token + printed checklist "route <domain> to http://ghost-editor:4747 in Cloudflare Zero Trust → Tunnels → Public hostnames" → optional AI endpoint/model, PageSpeed key), the overwrite confirmation, `preflight`, then `docker compose up -d --build` and `wait_health http://127.0.0.1:4747/api/health 90`; final message prints the URL, "create the owner account and save the recovery code", and the data volume name to back up. `--update` path: `git pull --ff-only`, `docker compose up -d --build`, `wait_health`.
- [ ] **Step 4: Run tests** → PASS; manual run of `./install.sh --dry-run --env-file /tmp/x.env` in a terminal to check prompt wording and hidden input.
- [ ] **Step 5: Commit** `feat(deploy): interactive install walkthrough, re-run and update`.

### Task 4: Docs and real-world verification
**Files:** Modify `docs/DEPLOY.md`, `README.md`, `docs/SPEC.md`, `docs/NFR-AUDIT.md`, `CLAUDE.md` (Commands section: `./install.sh`).

- [ ] **Step 1: Write docs**: "Guided install" first in `DEPLOY.md` (what it asks, the three modes, forwarded 443 vs tunnel for home servers, per-provider token scopes, re-run/`--update`, `--yes` variables table, manual setup kept below); README quick start points to it; a `SPEC.md` requirement (FR-DP-xx, next free number) and ROADMAP line.
- [ ] **Step 2: Verify for real** (network needed): build the Caddy image for at least `cloudflare` (`docker compose --profile caddy build caddy`), confirm `caddy validate` accepts the rendered Caddyfile for all four providers inside the image, and start the `tunnel` profile with a dummy token to confirm `cloudflared` starts and reports an auth error rather than a config error. Record what was and was not exercised (no real certificate or tunnel was issued) in `docs/NFR-AUDIT.md`.
- [ ] **Step 3: Run** `npx vitest run` and `npx tsc --noEmit` → PASS.
- [ ] **Step 4: Commit** `docs(deploy): guided install`.

## Self-review
- Spec coverage: three modes, four providers, `.env` only, compose untouched by the script, re-runnable, `--yes`/`--dry-run`/`--update`, health check and first-run text, KEK excluded, dev override preserved, internet-reachability warning, tests, docs/NFR record — all mapped to tasks.
- Names consistent across tasks (`GB_DNS_PLUGIN`, `DNS_API_TOKEN`, `COMPOSE_PROFILES`, function names).
