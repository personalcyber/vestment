# Migration bundle (move an installation) - design

Intent: move a test installation to production (new host, probably new domain, fresh empty data folder) without re-entering users, Ghost keys or secrets, and without sharing the test install's encryption key (`kek.key`).

## Approaches considered
1. Copy the data folder: exact, no code, but all-or-nothing and the production install inherits the test KEK.
2. **Encrypted migration bundle (chosen by the user).** Export decrypts secrets, seals everything under a passphrase; import re-encrypts under the target's own KEK.
3. CLI-only bundle: same format, no UI. Rejected: the web UI is where the owner works.

## Decisions (my calls where marked)
- One file `*.vestment-bundle`: magic `VSTB1`, scrypt salt, AES-256-GCM over a zip (`manifest.json`, `data.json`, `assets/<file>`). The passphrase is the only key; min 12 chars.
- Export is owner-only, needs a recent re-authentication (`requireRecentAuth`), session principals only (not API tokens). Audited as `migrate.export`. (my call)
- Groups the owner can include: users and access, sites and keys, themes with history, library (Wardrobe + pictures/fonts), form submissions, settings (AI and integration keys, security policy). Default on except form submissions.
- Never exported: passkeys (bound to the old domain), sessions, invites, login challenges, the audit log (the target keeps its own hash chain), deploy/audit/404 reports, routes backups, speed results, the IP salt. (my call)
- Import: owner only, or unauthenticated while the install has no users (setup screen). Rows are matched by id; a user is also matched by username. Existing rows are skipped, never overwritten. An imported `owner` becomes `admin` when the target already has an owner. All inserts run in one transaction; files are written first (content-addressed, harmless). Audited as `migrate.import`. (my call)
- Ids are preserved so form ids, site ids and theme ids keep working in deployed themes. Secrets are re-encrypted with the same AAD strings as the app uses.
- Anti-goals: no live sync, no merge of conflicting rows, no deploy to Ghost during import.
