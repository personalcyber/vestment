# Running Vestment

Vestment is a single Node.js process (Node 22.17 or newer) with a SQLite file and a folder of uploaded images. One person owns the install; it can manage several Ghost sites.

## Guided install (recommended)

A step-by-step walkthrough with screenshots, provider token setup and troubleshooting is in [`INSTALL.md`](INSTALL.md).

Clone the repository on the server and run the script. It asks a few questions, writes `.env` (readable only by you), builds and starts everything, and waits for the editor to answer. It numbers its steps, shows a summary of what it is about to set up (secrets hidden) before writing anything, reports its checks (Docker, the configuration, ports, DNS), and ends with what to do next for the mode you chose. `./install.sh --help` explains it, and `./install.sh --update` shows what changed in the new code.

```bash
git clone <this repo> && cd vestment
./install.sh
```

It needs Docker with the Compose plugin, version 2.18 or newer (the script waits for the editor's health check with `up --wait`, and Caddy or the tunnel start only after it passes). You choose how the editor is reached over HTTPS:

| Choice | What it does | Good for |
|---|---|---|
| **caddy** | Runs Caddy and gets a certificate by **DNS verification** through your DNS provider (Cloudflare, Route 53, DigitalOcean or Namecheap). The image is built locally with that provider's plugin. | A VPS, or a home server: no inbound port is needed to obtain the certificate. |
| **tunnel** | Runs `cloudflared` with your tunnel token. No open ports and no certificate to manage. | A home server behind a router, or a host you cannot open ports on. |
| **none** | Starts only the editor, published on `127.0.0.1:4747` (or the next free port if 4747 is taken: the installer tells you which) (this machine only), or on every network interface if you say so, for a LAN test without a proxy. | A proxy you already run on this host, or a LAN-only test. |

What it asks, in order: the HTTPS choice, the public address, whether visitors' browsers can reach that address from the internet, then the choice's details (DNS provider and API token with permission to edit DNS records, a certificate email; or the tunnel token), then optional AI endpoint, model and PageSpeed key. Tokens are typed hidden and are never printed.

**Visitors must be able to reach the editor.** Forms, waitlists, RSVPs and 404 reports on your deployed Ghost themes post from visitors' browsers to the editor's public address. Behind a router that means a forwarded port 443 (caddy) or a tunnel. The script warns you if you say it is not reachable.

**Namecheap** only accepts API calls from IP addresses you have allow-listed in its API settings: add this server's address first.

**Cloudflare tunnel, one step in the dashboard.** In *Zero Trust → Networks → Tunnels* create a tunnel, copy its token into the script, then add a public hostname that points your address to `http://ghost-editor:4747`.

Run it again at any time: your existing answers are the defaults (saved secrets are kept when you press Enter), unrelated `KEY=value` lines in `.env` are kept (comments are not), and it asks before overwriting (`--yes` overwrites without asking, so keep your own copy if you edited the file). If you switch the HTTPS choice, the front end you left (Caddy or the tunnel) is stopped and removed. `./install.sh --update` pulls, rebuilds and restarts. The encryption key is not in `.env`: it lives in the data volume, so back the volume up as described below.

For caddy with Cloudflare DNS the installer tests the token (active, its listed permissions when Cloudflare allows it, zone visible, DNS editable, using a temporary TXT record it removes again). In `--yes` mode a bad token is a warning; `GB_VERIFY_TOKEN=strict` makes it stop the install and `GB_VERIFY_TOKEN=no` skips the test (a `--dry-run` still runs it).

For automation, `./install.sh --yes` takes its answers from variables instead of asking: `GB_MODE` (caddy, tunnel, none), `GB_DOMAIN`, `GB_INTERNET` (yes/no), `GB_DNS_PROVIDER` (cloudflare, route53, digitalocean, namecheap), `GB_DNS_TOKEN`, `GB_ACME_EMAIL`, `GB_NAMECHEAP_USER`, `GB_AWS_ACCESS_KEY_ID`, `GB_AWS_SECRET_ACCESS_KEY`, `GB_AWS_REGION`, `GB_TUNNEL_TOKEN`, `GB_TRUST_PROXY` and `GB_LAN` (none mode), `GB_OLLAMA_URL`, `GB_OLLAMA_MODEL`, `GB_PSI_KEY`. `--dry-run` writes the env file and checks the Compose configuration without starting anything.

The rest of this page is the manual route and the reference.

## Quick start by hand (Docker)

```bash
git clone <this repo> && cd vestment
docker compose up -d
```

Open http://localhost:4747, create the owner account, and **save the recovery code** it shows. Then connect a Ghost site (its address and an Admin API key from *Ghost Admin → Settings → Integrations → Add custom integration*).

With the `caddy` or `tunnel` profile by hand, also set `COMPOSE_FILE=docker-compose.yml` in `.env`. Plain `docker compose` adds `docker-compose.override.yml`, which publishes the editor's port to this machine (what "none" mode wants); setting `COMPOSE_FILE` skips it.

Without Docker:

```bash
npm ci && npm run build:web
VESTMENT_DATA=./data npx tsx apps/server/src/main.ts      # listens on 127.0.0.1:4747
```

## Put TLS in front

With **caddy** or **tunnel** the editor has no published port at all, not even on loopback: Caddy and cloudflared reach it as `ghost-editor:4747` over the private Docker network, and the only way in from outside is through them. (`./install.sh` sets `COMPOSE_FILE=docker-compose.yml` for these modes, and `./install.sh --update` switches an older install over.) To reach the editor directly for debugging, use `docker compose exec ghost-editor ...` or temporarily run without `COMPOSE_FILE`.

The server speaks plain HTTP and listens on loopback by default. Expose it only through a reverse proxy that terminates TLS, for example Caddy:

```
editor.example.com {
  reverse_proxy 127.0.0.1:4747
}
```

Then set `VESTMENT_SECURE_COOKIES=1` (session cookies get the Secure flag) and, because the proxy sets `X-Forwarded-For`, `VESTMENT_TRUST_PROXY=1` (rate limits then see real visitor addresses; with this on, the editor uses the **last** address in `X-Forwarded-For`, the one your single trusted proxy appended, because earlier entries can be written by the visitor). Do not set `TRUST_PROXY` if visitors can reach the editor directly: they could fake the header.

## Spam and floods on public forms

The public form endpoint (`POST /f/:formId`) is the only unauthenticated write path. The editor protects it with a honeypot field, a 20 KB streamed body cap, and rate limits kept in the database so a restart does not reset them: 30 submissions a minute per visitor address, 5 a minute per visitor per form, and 60 a minute across all visitors for one form. Refused attempts are counted per form and day (`form_blocked` table). Behind a Cloudflare tunnel, set `VESTMENT_TRUST_PROXY=cloudflare` (the guided install does) so every visitor is counted under their own address instead of the tunnel's.

Add a Cloudflare rate-limiting rule as a first line of defence, so floods never reach your server: in the Cloudflare dashboard open *Security > WAF > Rate limiting rules*, create a rule for requests where *URI Path* starts with `/f/` and *Method* equals `POST`, count per IP address, for example 10 requests per 10 seconds, action *Block* for 1 minute. Cloudflare Turnstile can be added later as a challenge on the same path.

### Optional CAPTCHA

Off by default. Choose the site-wide default under *Workspace > Integrations > Spam protection (CAPTCHA)*; any form can follow it, turn it off, or pick its own provider in its settings. A missing or wrong answer is refused with "Please complete the check and try again" and nothing is stored, so a real visitor can retry. Only a provider that cannot be reached lets the entry through, and then it is flagged `captcha_unreachable` in the spam folder.

| | Cloudflare Turnstile | hCaptcha | Self-hosted |
|---|---|---|---|
| What the visitor's browser loads | a script from `challenges.cloudflare.com` | a script from `js.hcaptcha.com` | nothing from another host: a challenge from this editor, solved in the browser |
| What the provider learns | the visit and browser signals, as part of Cloudflare's check | the visit and browser signals; hCaptcha may ask the visitor to solve an image task | nothing: no third party is involved |
| Consent and privacy policy | name the provider; check whether your consent banner needs to cover it | same | no extra disclosure; it sets no cookie and stores nothing about the visitor |
| What it proves | a human-like browser, usually without any task | a human-like browser, sometimes with a task | only that the client spent some CPU time. It makes bulk spam costly but does not stop a patient script |
| Keys | site key (public, goes into the theme) and secret key (stays on this server, encrypted) | the same | none |

This server sends the provider only your secret key and the visitor's answer, never their address. The self-hosted check needs a secure page (`https`) because it uses the browser's WebCrypto; on a plain `http` page it can't be solved and visitors are asked to try again. Previews inside the editor load no third-party script, so a Turnstile or hCaptcha widget appears empty there; the self-hosted check works in previews.

## Install settings (environment variables)

Installs made before the rename used `GHOSTBUILDER_*` names. Those still work: the server reads `GHOSTBUILDER_X` when `VESTMENT_X` is unset. Rename them in your `.env` when convenient.

| Variable | Default | What it does |
|---|---|---|
| `PORT` / `HOST` | `4747` / `127.0.0.1` | Where to listen. The Docker image sets `HOST=0.0.0.0` (publish the port on loopback only, as docker-compose.yml does). |
| `VESTMENT_DATA` | `./data` | Database, images and the key file. |
| `VESTMENT_KEK` | generated `data/kek.key` | 32-byte key (hex or base64) that encrypts saved credentials. Keep it separate from backups if you can. |
| `VESTMENT_PUBLIC_URL` | none | The public address of **this editor**. Deployed themes send form entries, waitlist signups and 404 reports here, so forms don't work on a deployed site until it is set. |
| `VESTMENT_MATTERMOST_ALLOW_PRIVATE` | off | Set to `1` to accept a Mattermost webhook on a loopback or private-network address (and plain `http://`). Off by default so the server cannot be pointed at your internal network. |
| `VESTMENT_SECURE_COOKIES` | off | `1` when served over https. |
| `VESTMENT_TRUST_PROXY` | off | `1` only behind a proxy you control (last `X-Forwarded-For` entry). `cloudflare` behind a Cloudflare tunnel: the visitor address is taken from `CF-Connecting-IP`, but only for connections from a local or private address (the tunnel connector), never from a direct request. The guided install sets it for tunnel mode. |
| `VESTMENT_IMAGE_PROVIDERS` | built-in | JSON to point Unsplash/Pexels/Logo.dev at mirrors and to allow extra image hosts. |
| `GB_PORT` | `4747` | none mode only: the host port the editor is published on. The installer starts at 4747 (or the `GB_PORT` you give it) and moves up until it finds a free one; a re-run keeps the port this install's own editor already holds. |
| `VESTMENT_UPDATE_REPO` / `VESTMENT_UPDATE_BRANCH` | `personalcyber/vestment` / `main` | Where Administration → Updates looks for new code. |
| `VESTMENT_UPDATE_TOKEN` | unset | A read-only GitHub token (fine-grained, Contents: read) for a **private** repository; without it GitHub answers 404 and Updates cannot check. The host updater uses the clone's own git credentials. |
| `VESTMENT_UPDATE_CHECK` | `1` | `0` stops the editor asking GitHub for the newest commit. |
| `VESTMENT_SPEED_ENGINE` | `builtin` | `builtin` runs the speed test in the server's own Chromium (nothing is sent to Google; needs the browser below); `google` uses Google PageSpeed Insights. A request can pick either with `?engine=`. |
| `VESTMENT_PSI_KEY` / `VESTMENT_PSI_API` | none | Google PageSpeed key (higher quota) / a mirror of its API. Only used by the `google` engine. |
| `GB_BROWSER` | none | Build-time (`.env`, then rebuild): `1` puts Chromium and `playwright-core` into the Docker image and sets `VESTMENT_CHROMIUM` for you. Needed for the built-in speed test in Docker (about 400 MB more). |
| `VESTMENT_PLAYWRIGHT` / `VESTMENT_CHROMIUM` / `VESTMENT_CHROMIUM_NOSANDBOX` | none | Optional page screenshots and the built-in speed test: path to a Playwright install (otherwise `npm install playwright` in the project), a Chromium binary, and `1` to run Chromium without its sandbox (needed as root in a container). Not in the Docker image unless built with `GB_BROWSER=1`. |
| `OLLAMA_URL` / `OLLAMA_MODEL` | `http://127.0.0.1:11434/v1` / `llama3.1` | The default assistant model. Change provider in *AI & agents*. Inside Docker use `host.docker.internal` to reach a model on the host. |
| `OLLAMA_REASONING` | `none` | Sent to Ollama as `reasoning_effort`. `none` stops reasoning models (Qwen 3, Gemma, …) from thinking for minutes before each answer; set `low` or `medium` to allow some, or leave it empty to send nothing. |
| `VESTMENT_LLM_DEBUG` | off | Set to `1` to log a short summary of every model reply (what it said and which tools it called) to the server log, for working out why a model misbehaves. |

In Docker, only the variables Compose lists reach the editor; the optional ones above are forwarded when you put them in `.env` (leave them out to keep the default, an empty value is not the same as unset). `apps/server/test/install-settings.test.ts` fails if the server reads a variable Compose does not forward.

API keys for photo and logo search live in the dashboard (*Integrations*), not in the environment.

## Form submission notifications (email digests)

Admins and editors can get an email digest of new form submissions (contact, waitlist, RSVP) without logging in.

1. **Mail server.** An owner or admin enters it once under **Notifications → Mail server** in the editor: host, port, security (`tls` usually port 465, `starttls` usually 587, `none` only for a trusted local relay), user, password and the from address. The password is stored encrypted under the install key and is never shown again. **Send test** sends one message to an address you choose and shows the server's answer if it is refused. There are no environment variables for this; settings travel with **Move install** (the password is re-encrypted under the new key).
2. **Digest.** Each person switches their own digest on under **Notifications → Form digest**: hourly, daily or weekly, which sites and forms (default: all they may read), where it goes (any address they type), and how much it shows. *Counts* shows only numbers. *Preview* (default) adds up to 3 entries per form with a few short fields. *Full* adds every field, up to 50 entries per email. Only submissions that arrive after it is switched on are reported, and an empty period sends nothing. A person only ever receives forms of sites where they may read submissions (editors and managers of that site, owners and admins); this is re-checked on every send, so removing someone from a site stops their mail.
3. **Reliability.** A marker per person and form moves forward only after the mail server accepted the message, so a restart or a failed send never loses or repeats submissions. A failed send is retried three times, then again after 15 minutes, 30 minutes and so on (never later than the digest interval); the last error is shown in the editor and recorded in the audit log (`digest.failed`).
4. **Privacy.** Email is not an encrypted channel and submissions contain visitors' personal details. Prefer *counts* or *preview*, use a mail server you control or trust, and remember that a mailbox on another provider keeps its own copy. `VESTMENT_PUBLIC_URL` sets the link back to the editor at the bottom of each email.

**Per-site mail servers.** A site can have its own mail server, so its digests leave from its own address and through its own provider. In **Notifications → Mail server**, choose the site under *Server for*, then pick *Use this site's own mail server*, or *Send no notification email for this site*, or leave it on *Use the install-wide mail server* (the default). A form's digest goes through its site's own server when it has one, otherwise through the install-wide one; forms of themes not linked to a site always use the install-wide one. A digest that covers several sites is sent as one email per site, each through its own server, so one site's failing mail server never delays or repeats another's (the error names the site). Owners and admins manage the install-wide server and any site's; a site's managers manage only that site's. A site's password is encrypted separately from the others and is deleted with the site. A site that has no own server and there is no install-wide one reports "Mail is not set up for <site>". Submissions that arrive while a site's mail is switched off are reported if it is switched back on later.

**Slack.** A site can post its digests to a Slack channel through an incoming webhook (create one in Slack under Apps → Incoming Webhooks). In **Notifications → Slack**, choose the site and paste the webhook URL; *Send test* posts a short message. The URL is a secret: it is encrypted under the install key, bound to its site, never shown again (only its last four characters), and travels with a migration bundle. Only `https://hooks.slack.com/services/…` URLs are accepted. Under **Form submission digest**, *Send it by* chooses email, Slack or both; Slack posts go to the channel of each site that has a webhook (forms of sites without one are skipped for a Slack-only digest), need no mail server or address, and are grouped, retried and marked like email, so nothing is posted twice once Slack accepted it (if one channel of *both* fails, the run is retried and only the failed channel is asked again within it). Everyone in the channel can read the post, and visitor text is escaped so it cannot mention people or channels, so prefer *counts* or *preview*. Site managers, owners and admins can set a site's webhook. Tools: `get_slack_settings`, `update_slack_settings`, `send_test_slack` (each takes the site's `siteId`).

**Mattermost.** A site can also post its digests to a Mattermost channel through an incoming webhook (create one in Mattermost under Integrations → Incoming Webhooks). In **Notifications → Mattermost**, choose the site and paste the webhook URL (`https://chat.example.com/hooks/<26 characters>`, optionally under a path prefix); *Send test* posts a short message. It is stored, hidden, migrated and removed exactly like the Slack URL. Because Mattermost is self-hosted, any host is accepted, but the server refuses loopback, private, link-local and other internal addresses (checked when the URL is saved and again after DNS when a message is posted), so it cannot be pointed at your internal network. If your Mattermost runs on the same private network or Docker host, set `VESTMENT_MATTERMOST_ALLOW_PRIVATE=1`; plain `http://` URLs are then accepted too. The Mattermost certificate must be publicly trusted (there is no private-CA option). Under **Form submission digest**, *Send it by* also offers Mattermost and *Email, Slack and Mattermost*; everything said about Slack above (per-site channels, retries, markers, no mail server needed) applies. Visitor text is escaped so it cannot mention anyone (`@channel`, `@here`, `@name`) or inject Markdown or links. The tools `get_mattermost_settings`, `update_mattermost_settings` and `send_test_mattermost` manage it with the same permissions as Slack.

**Floods.** When a form gets more new entries than its threshold between two digests (setting **Notification flood threshold** on the form, default 20), that form shows up as one summary line on every channel (email, Slack, Mattermost) instead of entries, for example "200 new submissions, 35 flagged as spam, 12 blocked. Many entries arrived at once, so none are shown here". Spam-flagged entries are counted but never previewed, and refused attempts (rate limit, honeypot) are counted per minute. A digest is still sent only when there is at least one new genuine entry.

The assistant, MCP and REST tools `get_smtp_settings`, `update_smtp_settings`, `send_test_email` (each takes an optional `siteId` for a site's own server), `get_digest_settings`, `update_digest_settings` and `send_digest_now` manage the same settings with the same permissions.

## Keeping calendar pages fresh

Event and calendar sections are baked into the theme when it is deployed. In the editor, **Deploy → Keep this site up to date** redeploys on a schedule inside the running editor (it only uploads when the result changed). To drive it from outside instead, call the deploy endpoint from cron or CI with an API token: `curl -X POST -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"confirmReplace":false}' https://editor.example.com/api/v1/themes/<theme-id>/deploy`. That always deploys; it does not compare with the last deploy.

## Backups

**Update backups.** Every update from Administration → Updates first copies the database to `backups/pre-update-<UTC time>-<old commit>.db` in the data volume (`/data/backups` in Docker); the newest five are kept. The copy is SQLite's own `VACUUM INTO`, so it is consistent while the editor runs, and it is checked before it is kept. Rolling back does **not** restore it (the old code runs on a database a newer version already changed, because migrations only add). To restore one by hand, with the editor stopped:

```bash
docker compose stop ghost-editor
docker compose run --rm --no-deps --entrypoint sh ghost-editor -c 'cp /data/backups/pre-update-<...>.db /data/vestment.db && rm -f /data/vestment.db-wal /data/vestment.db-shm'   # ghostbuilder.db on installs made before the rename
docker compose up -d
```

This protects against a bad update, not against losing the disk: the folder is inside the same volume, so keep your own copy as below.

Back up the whole data folder (`/data` in Docker): `vestment.db` (`ghostbuilder.db` on installs made before the rename; the server keeps using whichever exists), the `assets/` images and `kek.key`. The key file is what makes the stored Ghost credentials readable, so a database restored without it can't connect to your sites (you would re-enter the keys). Stop the container (or use `sqlite3 .backup`) while copying the database.

## Upgrading

**From a version before the guided install:** the compose file used to hard-code `VESTMENT_SECURE_COOKIES=1` and `VESTMENT_TRUST_PROXY=1`; they now come from `.env`, and with no `.env` they default to off. Run `./install.sh` once (choose *none* if you keep your own proxy) before `docker compose up`, or you will lose the Secure cookie flag. If you edited `docker-compose.yml`, `git pull` will refuse until you stash or revert that edit.

```bash
git pull && docker compose build && docker compose up -d
```

Database changes are applied automatically on start and are additive. Take a backup first.

### One-click updates (Administration → Updates)

The owner can see whether GitHub has newer code and update from the admin panel. The editor container is deliberately not given access to Docker (that would be root on the host), so a small job on the **host** does the work:

```bash
./install.sh --enable-updater      # once, in the Vestment folder; ./install.sh --disable-updater turns it off
```

This adds a per-user cron entry that runs `deploy/updater.sh` every minute. The editor only drops a request file in `./update/`; the script then runs `git pull --ff-only` and `docker compose up -d --build` (stamping the new commit into the image), waits for the editor to answer, and **rolls back to the previous commit if it does not**. Before it replaces anything it keeps the running image (as `ghost-editor-rollback:<project>`) and takes an **update backup** of the database (below), so a failed update is undone by restarting the kept image, in seconds and without a build; with no kept image it rebuilds the old commit as before. If the backup cannot be taken, the update stops and nothing is changed. Rolling back restores the code, not the database. If `git pull` cannot fast-forward (local changes, diverged history) nothing is changed and the panel says so. Progress and the log appear in the panel; the same log is kept in `~/.vestment-updater/update.log`.

- The folder needs Docker access for the user whose cron runs it. Settings the rebuild needs that are not in `.env` (for example `GB_BIND=0.0.0.0` in none mode, or `COMPOSE_PROJECT_NAME`) go in `update/updater.env`.
- Nothing the editor writes is executed or used as a path by the script; a request is "go", an id, and a target (`main` or a release tag such as `v2026.50`) that the script checks against a strict pattern, and always quotes, before using it.
- Until you run `--enable-updater` the panel still shows what is new and how to turn updates on. Images built without the installer or the updater do not know their commit; rebuild once with `GB_COMMIT=$(git rev-parse HEAD) docker compose up -d --build`.
- Themes already deployed to Ghost are not changed by an update; redeploy a theme to give it the new generator code.

### Update channels (weekly or latest source)

Administration → Updates has a **channel** setting (stored in `update/channel.json`; `./install.sh --channel weekly|source` or `GB_CHANNEL` sets it, and a new install defaults to **weekly**; an install made before channels existed keeps following **source** until the owner changes it).

- **Weekly:** the most recent weekly release. The `release` GitHub Actions workflow runs every Monday (and by hand), skips the week when `main` has not changed, runs typecheck, `npm test` (including gscan) and the build, and publishes nothing if any of it fails. It tags `vYYYY.WW`, creates a GitHub release whose notes are the matching entry in [`CHANGELOG.md`](../CHANGELOG.md) (**no entry, no release**: write it first, `node scripts/release-notes.mjs --draft vYYYY.WW` prints a starting point), and moves a rolling `weekly` tag. It also pushes the image `ghcr.io/personalcyber/vestment:<tag>` (plus `weekly` and `sha-<commit>`), built from the same tested commit.
- **Latest source:** the tip of `main`, as before: fastest, least settled.

The panel shows what is running, what the channel offers, and the notes (release notes, or the commit list), with a link to the changelog. Every request carries the target the channel resolved to, and `deploy/updater.sh` checks out that tag (or `main`), health-checks and rolls back exactly as above.

**Signed images.** For a release, the updater first pulls the image from GHCR (no credentials: the package is public) and runs it without a build **only if** `cosign verify` passes on the pulled digest (keyless, identity = this repository's `release.yml` workflow). A missing image, a missing `cosign`, or a failed verification means a normal source build of the same tag; an image that fails verification is never started. Install cosign on the host ([install guide](https://docs.sigstore.dev/cosign/system_config/installation/)); settings go in `update/updater.env`: `VESTMENT_VERIFY=0` skips the check (air-gapped installs, which cannot reach Sigstore), `VESTMENT_PULL_IMAGE=0` always builds from source, `VESTMENT_IMAGE_REPO` and `VESTMENT_COSIGN_IDENTITY` point at a fork. Verify by hand: `cosign verify ghcr.io/personalcyber/vestment:v2026.50 --certificate-identity-regexp '^https://github.com/personalcyber/vestment/\.github/workflows/release\.yml@.*' --certificate-oidc-issuer https://token.actions.githubusercontent.com`.

**One-time setup after the first release (an owner of the repository):** a new GHCR package starts private and a workflow cannot change that. In GitHub: Packages → `vestment` → Package settings → link it to this repository, then Danger Zone → Change visibility → Public. The image holds no secrets: the build context excludes `.env`, `data`, `.git` and `update` (`.dockerignore`, checked by a test).

**Going back.** Switching from source to weekly can mean an *older* commit; the panel says so before it asks. Database migrations only ever add tables and columns, so an older version normally starts on a newer database, but data written by a newer feature may be ignored. A database backup is taken before every update (see above); a rollback restores code, not data.

## Security notes

- Credentials (Ghost Admin keys, staff tokens, AI keys) are encrypted at rest and never sent back to the browser.
- The only public endpoints are the form/waitlist endpoint (`/f/…`), the 404 report (`/e/missing`) and the health check. The first two accept requests only from your connected sites' origins, are size-capped and rate-limited, and always answer in a way that reveals nothing about what was stored.
- The API token (Account → API token) can deploy themes and create draft posts (it cannot publish a post or send a newsletter: that is done on the Ghost site). Treat it like a password.
- Dashboard thumbnails: when Playwright and Chromium are installed (see `VESTMENT_PLAYWRIGHT` above), the server draws a PNG of each theme's home page in the background (about 5 seconds after the last edit, after a deploy, and for missing ones shortly after start) and stores it in `<data dir>/thumbs/<theme id>.png`, with a `theme_thumbs` table recording which version it shows. The dashboard shows these small cached images instead of rendering every theme live. It shows one light image per theme and ignores the editor's dark mode. Without a server-side browser (the Docker image has none), the theme editor draws the pictures: a few seconds after the last edit, when you leave, and once when you open a theme whose picture is missing or older than the theme, it renders the home page in a hidden frame, paints it into a PNG in your browser and uploads it (`PUT /api/themes/:id/thumb.png?v=…`, only for the theme's current version). The dashboard never draws anything: it shows the stored picture, or the live page for a theme that has none yet. Only the first picture uploaded for a version is kept, and `GET /api/themes/:id/thumb.png` reports who drew it in the `X-Thumb-Source` header (`server` or `editor`). Pictures hosted on other sites can't be read by the browser and are left out of these images; the server-side path doesn't have that limit. The images are deleted with their theme, are not part of an export or migration, and are redrawn on the new install. They are derived data: deleting the folder is safe.
- Screenshots run a real browser on the server; it is limited to the page and its own theme files (all other requests are aborted), but it still executes the theme's code-injection scripts, so only enable it for a theme you trust.
- Web research in the post creator: Vestment never fetches a web page itself; your Firecrawl server does. A person can paste a page address as well as pick a search result. Vestment refuses addresses that are plainly private (localhost, private and link-local ranges, internal-looking names, names that resolve to them) before the address is allowed, but Firecrawl resolves names and follows redirects on its own. Run Firecrawl on a network that cannot reach your internal services or cloud metadata address.
- `node:sqlite` is still marked experimental by Node; the server prints a warning on start. It works on Node 22.17+.
- Nothing here has been run against a production Ghost install by its author: deploy to a staging site first, and keep *Upload only* (don't activate) until you've looked at the result.

## Moving to a new install

To promote a test install to production, use **Administration → Move install** (see the user guide): export an encrypted bundle on the old install, then restore it from the new install's setup screen. The new install keeps its own `kek.key`; set `VESTMENT_PUBLIC_URL` there. Copying the whole data folder also works, but it carries the old install's `kek.key` and all test data with it.

## Checks you can run

```bash
npm test                      # unit and API tests
node scripts/sweep.cjs        # every section x phone/tablet/desktop x light/dark: overflow, contrast, tap targets
node scripts/e2e-m5.cjs       # browser tests (see the README for the full list)
```

## Accounts, sign-in and audit log

- **Accounts:** the first person to open the editor creates the owner. Owners and admins invite others from **Admin → Users** (a one-time link; there is no email service). Each user gets viewer, editor or manager on each site.
- **Passkeys need HTTPS** (or `localhost`) and a domain name, not an IP address. Put a TLS proxy in front and set `VESTMENT_PUBLIC_URL`. Override with `VESTMENT_RP_ID` and `VESTMENT_ORIGIN` if the proxy changes the host. On a plain-http LAN address the passkey option explains why it is unavailable; passwords and authenticator-app codes still work.
- **`VESTMENT_AUDIT_STDOUT=1`** prints one JSON line per audit event for a log shipper.
- **Locked out?** Run `npx tsx apps/server/src/main.ts --reset-owner <username>` on the server. It clears that owner's password, app code and passkeys and prints a one-time link.
- **Back up** `vestment.db` (or `ghostbuilder.db` on older installs) (it now holds users, passkeys, grants, tokens and the chained audit log) and `kek.key`.
