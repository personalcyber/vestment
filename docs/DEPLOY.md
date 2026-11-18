# Running Ghost-Editor

Ghost-Editor is a single Node.js process (Node 22.17 or newer) with a SQLite file and a folder of uploaded images. One person owns the install; it can manage several Ghost sites.

## Quick start (Docker)

```bash
git clone <this repo> && cd ghostbuilder
docker compose up -d
```

Open http://localhost:4747, create the owner account, and **save the recovery code** it shows. Then connect a Ghost site (its address and an Admin API key from *Ghost Admin → Settings → Integrations → Add custom integration*).

> The Dockerfile and compose file have **not been built or run** by their author (no Docker daemon was available). Check the first build yourself.

Without Docker:

```bash
npm ci && npm run build:web
GHOSTBUILDER_DATA=./data npx tsx apps/server/src/main.ts      # listens on 127.0.0.1:4747
```

## Put TLS in front

The server speaks plain HTTP and listens on loopback by default. Expose it only through a reverse proxy that terminates TLS, for example Caddy:

```
editor.example.com {
  reverse_proxy 127.0.0.1:4747
}
```

Then set `GHOSTBUILDER_SECURE_COOKIES=1` (session cookies get the Secure flag) and, because the proxy sets `X-Forwarded-For`, `GHOSTBUILDER_TRUST_PROXY=1` (rate limits then see real visitor addresses). Do not set `TRUST_PROXY` if visitors can reach the editor directly: they could fake the header.

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `PORT` / `HOST` | `4747` / `127.0.0.1` | Where to listen. The Docker image sets `HOST=0.0.0.0` (publish the port on loopback only, as docker-compose.yml does). |
| `GHOSTBUILDER_DATA` | `./data` | Database, images and the key file. |
| `GHOSTBUILDER_KEK` | generated `data/kek.key` | 32-byte key (hex or base64) that encrypts saved credentials. Keep it separate from backups if you can. |
| `GHOSTBUILDER_PUBLIC_URL` | none | The public address of **this editor**. Deployed themes send form entries, waitlist signups and 404 reports here, so forms don't work on a deployed site until it is set. |
| `GHOSTBUILDER_SECURE_COOKIES` | off | `1` when served over https. |
| `GHOSTBUILDER_TRUST_PROXY` | off | `1` only behind a proxy you control. |
| `GHOSTBUILDER_IMAGE_PROVIDERS` | built-in | JSON to point Unsplash/Pexels/Logo.dev at mirrors and to allow extra image hosts. |
| `GHOSTBUILDER_PSI_KEY` / `GHOSTBUILDER_PSI_API` | none | Google PageSpeed key (higher quota) / a mirror of its API. |
| `GHOSTBUILDER_PLAYWRIGHT` / `GHOSTBUILDER_CHROMIUM` / `GHOSTBUILDER_CHROMIUM_NOSANDBOX` | none | Optional page screenshots: path to a Playwright install (otherwise `npm install playwright` in the project), a Chromium binary, and `1` to run Chromium without its sandbox (needed as root in a container). Not part of the Docker image. |
| `OLLAMA_URL` / `OLLAMA_MODEL` | `http://127.0.0.1:11434/v1` / `llama3.1` | The default assistant model. Change provider in *AI & agents*. Inside Docker use `host.docker.internal` to reach a model on the host. |
| `OLLAMA_REASONING` | `none` | Sent to Ollama as `reasoning_effort`. `none` stops reasoning models (Qwen 3, Gemma, …) from thinking for minutes before each answer; set `low` or `medium` to allow some, or leave it empty to send nothing. |
| `GHOSTBUILDER_LLM_DEBUG` | off | Set to `1` to log a short summary of every model reply (what it said and which tools it called) to the server log, for working out why a model misbehaves. |

API keys for photo and logo search live in the dashboard (*Integrations*), not in the environment.

## Backups

Back up the whole data folder (`/data` in Docker): `ghostbuilder.db`, the `assets/` images and `kek.key`. The key file is what makes the stored Ghost credentials readable, so a database restored without it can't connect to your sites (you would re-enter the keys). Stop the container (or use `sqlite3 .backup`) while copying the database.

## Upgrading

```bash
git pull && docker compose build && docker compose up -d
```

Database changes are applied automatically on start and are additive. Take a backup first.

## Security notes

- Credentials (Ghost Admin keys, staff tokens, AI keys) are encrypted at rest and never sent back to the browser.
- The only public endpoints are the form/waitlist endpoint (`/f/…`), the 404 report (`/e/missing`) and the health check. The first two accept requests only from your connected sites' origins, are size-capped and rate-limited, and always answer in a way that reveals nothing about what was stored.
- The API token (Account → API token) can deploy themes and publish posts. Treat it like a password.
- Screenshots run a real browser on the server; it is limited to the page and its own theme files (all other requests are aborted), but it still executes the theme's code-injection scripts, so only enable it for a theme you trust.
- `node:sqlite` is still marked experimental by Node; the server prints a warning on start. It works on Node 22.17+.
- Nothing here has been run against a production Ghost install by its author: deploy to a staging site first, and keep *Upload only* (don't activate) until you've looked at the result.

## Checks you can run

```bash
npm test                      # unit and API tests
node scripts/sweep.cjs        # every section x phone/tablet/desktop x light/dark: overflow, contrast, tap targets
node scripts/e2e-m5.cjs       # browser tests (see the README for the full list)
```

## Accounts, sign-in and audit log

- **Accounts:** the first person to open the editor creates the owner. Owners and admins invite others from **Admin → Users** (a one-time link; there is no email service). Each user gets viewer, editor or manager on each site.
- **Passkeys need HTTPS** (or `localhost`) and a domain name, not an IP address. Put a TLS proxy in front and set `GHOSTBUILDER_PUBLIC_URL`. Override with `GHOSTBUILDER_RP_ID` and `GHOSTBUILDER_ORIGIN` if the proxy changes the host. On a plain-http LAN address the passkey option explains why it is unavailable; passwords and authenticator-app codes still work.
- **`GHOSTBUILDER_AUDIT_STDOUT=1`** prints one JSON line per audit event for a log shipper.
- **Locked out?** Run `npx tsx apps/server/src/main.ts --reset-owner <username>` on the server. It clears that owner's password, app code and passkeys and prints a one-time link.
- **Back up** `ghostbuilder.db` (it now holds users, passkeys, grants, tokens and the chained audit log) and `kek.key`.
