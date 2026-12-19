# Security policy

Vestment stores Ghost Admin API keys and runs a public form endpoint, so we take reports seriously.

## Supported versions

Only the latest weekly release (the newest `vYYYY.WW` tag, image tag `weekly`) receives security fixes. Installs on the "Latest source" channel follow `main`. Please update before reporting, and say which version or commit you tested.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

1. Preferred: use GitHub's private reporting: **Security → Report a vulnerability** on https://github.com/personalcyber/vestment/security/advisories/new
2. Or email **security@personalcyber.com** with the details.

Useful details: affected version or commit, what an attacker can do, steps to reproduce, and whether it needs a signed-in user. Do not include real Ghost keys or other live secrets in a report.

## What to expect

- Acknowledgement within **7** days.
- A first assessment within **21** days, then updates as we work on a fix.
- Fixes ship in the next weekly release, or sooner for serious issues. The release notes (`CHANGELOG.md`, "Security") credit the reporter unless you prefer not to be named.
- Please give us a reasonable time to fix the issue before disclosing it publicly.

## Scope

In scope: the editor server and web app, the REST API and MCP endpoint, the public endpoints (`/f/:formId`, `/e/missing`, `/api/health`), the generated themes, `install.sh`, `deploy/updater.sh`, and the release workflow and image.

Out of scope: findings that need an already-compromised host or owner account, denial of service by raw traffic volume, and problems in Ghost, Docker, Caddy or other upstream software (report those upstream).

## Keeping your own install safe

Never commit a real `.env`, the `data/` directory or Ghost keys. Release images are signed with keyless cosign; `deploy/updater.sh` verifies the signature before it runs an update.
