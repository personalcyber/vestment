# Multiple accounts, roles, per-site access, sign-in methods and audit logging — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the single-owner install into a multi-account one: several users, instance roles, per-site access, sign-in by password, password + TOTP, or passkey, and a searchable, tamper-evident audit log.

**Architecture:** A `users` table replaces the lone `owner` row. Every request resolves to a `Principal` (user + how they authenticated). One new module (`access.ts`) holds the permission matrix and a path-scope middleware that maps `/api/sites/:id/**`, `/api/themes/:id/**`, `/api/forms/:formId/**` and `/api/audits/:id/**` to a site, so handlers need few edits. Sign-in is a small state machine in `auth.ts` (password → optional second factor, or passkey). Audit rows gain structured fields and a hash chain.

**Tech Stack:** Hono, `node:sqlite` (additive migrations), zod v3, `node:crypto` (scrypt, HMAC for TOTP), `@simplewebauthn/server` + `@simplewebauthn/browser` (WebAuthn), `qrcode` (TOTP enrolment QR), React (no router), vitest, Playwright (virtual authenticator, Chromium only).

**Spec:** No separate spec exists. This plan implements the request in this conversation ("multiple accounts, account roles and access per site, and logging; username + password + MFA or passkey") and **revises** `docs/SPEC.md` FR-AC-01, FR-AC-04, FR-SEC-03, FR-SEC-04, NFR-01, NFR-04 and §4.1 (single owner). The decisions in "Global Constraints" are the spec; Task 13 writes them into `docs/SPEC.md`.

## Global Constraints

- Node ≥ 22.17, ESM, one root tsconfig, zod pinned to v3 (one copy), `node:sqlite`. Migrations are **additive only** (`CREATE … IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN` guarded by `PRAGMA table_info`), as in `apps/server/src/db.ts`.
- Secrets (TOTP secrets, any credential) are encrypted with the KEK via `encrypt(kek, text, aad)` with `aad = "user:<id>:totp"` etc., and are **never returned** to the browser after creation. Recovery codes and API tokens and invite tokens are stored as `sha256` hashes only and shown once.
- Passwords: `scrypt` (`hashPassword`/`verifyPassword` in `crypto.ts`), minimum 10 characters, maximum 256.
- **Instance roles:** `owner` (everything, manages owners/admins), `admin` (manages users and all sites, not owners), `user` (only sites they are granted). At least one active owner must always exist.
- **Site roles** (per user per site): `viewer` (view themes, previews, audits; no form submissions), `editor` (viewer + edit themes, use the image library, view/export form submissions), `manager` (editor + deploy, replace the live theme, edit site credentials and Ghost settings, delete the site, manage that site's members). Owners/admins hold `manager` on every site implicitly.
- A theme with no site is visible to its creator (`themes.created_by`) and to owners/admins only.
- Shared library (images, "My sections") is instance-wide: readable by every signed-in user, writable by anyone who is `editor` somewhere or admin/owner. Integrations (provider keys), security settings, users and the instance-wide audit log are owner/admin only.
- Resources a principal cannot see answer **404**, never 403 (no existence leak). 403 only for visible resources lacking the permission.
- Sign-in methods per account: `password`, `password + totp`, `passkey` (discoverable credential, user verification required). Accounts may hold several methods; a passkey login counts as multi-factor. Policy `requireMfa` ∈ `none | admins | everyone` (default `none`); a user subject to the policy who has neither TOTP nor a passkey can only reach the enrolment screens.
- TOTP: RFC 6238, SHA-1, 6 digits, 30 s step, accepts ±1 step, a code can be used once. 10 recovery codes, 10 characters from `[a-z2-9]` excluding look-alikes, single use.
- Passkeys need a **secure context** (HTTPS or `localhost`). Relying-party id and origin come from `GHOSTBUILDER_RP_ID` / `GHOSTBUILDER_PUBLIC_URL`; the UI must say plainly when passkeys are unavailable (plain-http LAN address) and keep TOTP working.
- Sessions are per user, listable and revocable, 7-day absolute and 12-hour idle by default (configurable). Cookie `gb_session`, `HttpOnly`, `SameSite=Strict`, and mutating cookie requests still need header `x-gb-csrf: 1`.
- Login responses never reveal whether a username exists (same message and similar timing). Throttle by account and by IP: 5 failures → 15-minute lock.
- Sensitive actions need a **recent re-authentication** (≤ 5 minutes): disable MFA, remove a passkey, create/revoke API tokens, delete a user, change a role, export the audit log.
- Audit rows store actor user id and name, never secrets, and a **hashed** client IP (salted, as forms do) plus a shortened user agent; chained with `hash = sha256(prev_hash + canonical_json(row))`.
- **Account deletion:** *Delete my account* removes only the caller (refused for the last active owner). The old whole-instance wipe becomes **Erase all data**, owner only, requiring password (or passkey) plus recent re-authentication and the typed word `DELETE`.
- The public endpoints stay public and unchanged: `/f/:formId`, `/e/missing`, `/api/health`, and the auth endpoints.
- Docs, commits and PR text in normal English; commit trailers `Co-Authored-By` and `Claude-Session`; develop on a feature branch and open a PR. Run `npx tsc --noEmit` and `npx vitest run` before each commit.

## Review Focus

- **Passkeys over plain http.** The editor at `http://192.168.5.17:4747` is not a secure context, so `navigator.credentials` is unavailable. Expect: passkey buttons are replaced by an explanation, server refuses registration with a clear error, password and TOTP are unaffected. (Task 6.)
- **Locking everyone out.** Demoting, disabling or deleting the last active owner, or enforcing `requireMfa: everyone` before any owner has MFA. Expect: refused with a clear message / owner is walked through enrolment first. (Tasks 4, 7.)
- **Upgrading a live single-owner install.** Existing owner, password, open sessions, the old API token (already in MCP clients) and old audit rows must keep working after the migration. (Task 1, 8, 9.)
- **IDOR on ids.** A user with access to site A requesting a theme, form, submission, audit, asset-usage or deploy that belongs to site B by id, including via `/api/v1/tools/*` and `/mcp`. Expect 404 and no data. (Tasks 3, 8.)
- **Second-factor edge cases.** Code reuse within the same step, clock skew of one step, recovery code reuse, MFA step abandoned halfway (challenge expiry), and password change or role change leaving old sessions alive. (Tasks 5, 2.)

---

## File Structure

| File | Responsibility |
|---|---|
| `apps/server/src/db.ts` (modify) | New tables and guarded `ALTER`s; owner/session/token/audit migration. |
| `apps/server/src/users.ts` (create) | User store: create/get/list/update/disable, site grants, invites, `lastOwnerGuard`. |
| `apps/server/src/auth.ts` (create) | `Principal`, sessions, login state machine, step-up check, throttle. |
| `apps/server/src/totp.ts` (create) | RFC 6238 generate/verify, otpauth URI, recovery codes. |
| `apps/server/src/passkeys.ts` (create) | WebAuthn option/verify wrappers, RP config, credential store. |
| `apps/server/src/access.ts` (create) | Roles, `can()`, `scopeMw`, list filters. |
| `apps/server/src/tokens.ts` (create) | Per-user API tokens. |
| `apps/server/src/auditlog.ts` (create) | `logEvent`, hash chain, query, export, retention, stdout sink. |
| `apps/server/src/app.ts` (modify) | Wire the above; replace `owner`/single-token logic; scope mounts; new routes. |
| `apps/server/src/tools.ts`, `mcp.ts` (modify) | Principal-aware tools with a `needs` permission and resource resolver. |
| `apps/web/src/Login.tsx`, `Security.tsx`, `Admin.tsx`, `AuditView.tsx` (create) | Sign-in, account security, admin area, audit viewer. |
| `apps/web/src/App.tsx`, `Editor.tsx`, `api.ts` (modify) | Principal in state, permission-aware UI, read-only editor. |
| `docs/SPEC.md`, `docs/DEPLOY.md`, `docs/USER-GUIDE.md`, `CLAUDE.md` (modify) | Revised requirements and operator notes. |

---

### Task 1: Schema and migration

**Files:**
- Modify: `apps/server/src/db.ts`
- Create: `apps/server/src/users.ts` (types and `migrateLegacyOwner` only; the rest in Task 4)
- Test: `apps/server/test/migrate.test.ts`

**Interfaces:**
- Produces: tables `users(id TEXT PK, username TEXT UNIQUE NOCASE, display_name TEXT, role TEXT CHECK in ('owner','admin','user'), pw_hash TEXT NULL, status TEXT CHECK in ('active','disabled','invited'), totp_secret_enc TEXT NULL, totp_last_step INTEGER NULL, created INTEGER, last_login INTEGER NULL)`, `passkeys(id TEXT PK, user_id, credential_id TEXT UNIQUE, public_key BLOB, counter INTEGER, transports TEXT, name TEXT, created INTEGER, last_used INTEGER NULL)`, `recovery_codes(user_id, code_hash, used INTEGER)`, `site_members(user_id, site_id, role TEXT CHECK in ('viewer','editor','manager'), PRIMARY KEY(user_id, site_id))`, `invites(id, token_hash, role, grants TEXT, created_by, expires, used INTEGER)`, `login_challenges(id, user_id, kind, expires, data)`, `api_tokens(id, user_id, name, token_hash, scope TEXT CHECK in ('full','read'), expires NULL, created, last_used NULL, revoked INTEGER)`. Guarded `ALTER`s: `sessions` + `user_id, created, last_seen, ua, ip_hash, method`; `themes` + `created_by`; `audit` + `actor_user_id, site_id, theme_id, ip_hash, ua, outcome, prev_hash, hash`.
- `export function migrateLegacyOwner(db: DatabaseSync): void` — idempotent.

- [ ] **Step 1: Write the failing test** `migrate.test.ts`: build a DB with the *old* schema (owner row `alice`, an `api_token` row, two `sessions`, three `audit` rows), call `openDb` on it, then assert: `users` has one row `{username:'alice', role:'owner', status:'active', pw_hash: <the old hash>}`; `api_tokens` has one row `{name:'Migrated token', scope:'full', token_hash: <the old hash>}` owned by alice; both sessions now carry `user_id` of alice; every old audit row still readable with `actor` unchanged and `hash` filled in a valid chain; running `openDb` twice changes nothing.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/migrate.test.ts` — expect FAIL (tables missing).
- [ ] **Step 3: Implement** the DDL in `db.ts` and `migrateLegacyOwner` in `users.ts`, called at the end of `openDb`. Keep the `owner` and `api_token` tables (never dropped, no longer read) so a rollback still works. Backfill the audit chain oldest→newest using the same canonicalisation as Task 9 (import `chainHash` from `auditlog.ts`; create that tiny pure function here first and move on).
- [ ] **Step 4: Run** the test, then `npx vitest run` — expect PASS.
- [ ] **Step 5: Commit** `feat: users, passkeys, grants, tokens and audit-chain schema with legacy owner migration`.

---

### Task 2: Principals, sessions and the password login

**Files:**
- Create: `apps/server/src/auth.ts`
- Modify: `apps/server/src/app.ts` (replace `authMw`, `issueSession`, `/api/auth/*` handlers, `failures` map)
- Test: `apps/server/test/auth.test.ts` (extend the existing "auth" cases in `api.test.ts` to still pass)

**Interfaces:**
- Produces:
  ```ts
  export type Method = "password" | "password+totp" | "passkey" | "token";
  export interface Principal { userId: string; username: string; role: "owner"|"admin"|"user"; method: Method; sessionId?: string; tokenId?: string; tokenScope?: "full"|"read"; authedAt: number }
  export function createAuth(deps: { db; kek; secureCookies: boolean; trustProxy: boolean; now?: () => number }): {
    middleware: MiddlewareHandler;             // sets c.set("principal", Principal) or answers 401
    startLogin(username: string, password: string, ctx: ReqInfo): Promise<{ status: "ok"; principal: Principal } | { status: "mfa"; challenge: string; methods: ("totp"|"recovery")[] } | { status: "denied" }>;
    issueSession(c: Context, userId: string, method: Method): Principal;
    listSessions(userId: string): SessionView[]; revokeSession(userId: string, sessionId: string): void; revokeAll(userId: string, exceptSessionId?: string): void;
    requireRecentAuth(p: Principal, maxAgeMs?: number): void;   // throws HttpError(403, {code:"reauth_required"})
  };
  export const principal = (c: Context): Principal;
  ```
- Consumes: Task 1 tables.

- [ ] **Step 1: Write failing tests** in `auth.test.ts`: (a) first-run `POST /api/auth/setup` still creates an `owner` user and returns `{ok:true, apiToken}` once; (b) login with right password → 200 and `GET /api/auth/me` returns `{userId, username, role:'owner', method:'password'}`; (c) wrong password and unknown username return the **identical** body and status 401; (d) 5 failures for one username from one IP → 429 `Too many attempts`, and a *different* IP is not locked for another user; (e) disabled user cannot log in and their open sessions stop working; (f) a session idle > 12 h is rejected, > 7 d absolute is rejected (inject `now`); (g) `POST /api/auth/password` invalidates that user's other sessions only, not other users'.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/auth.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** `auth.ts`; in `app.ts` delete the `owner`/`failures` code and call `auth.startLogin`. Equalise timing for unknown users by verifying against a fixed dummy scrypt hash. `me` returns permissions via `access.describe(principal)` once Task 3 exists (return `[]` for now). Keep `actor(c)` returning `principal.username` so every existing `audit(actor(c), …)` call keeps working.
- [ ] **Step 4: Run** the whole suite — the old "auth" tests in `api.test.ts` must still pass unmodified.
- [ ] **Step 5: Commit** `feat: user principals, per-user sessions with idle/absolute expiry, uniform login errors`.

---

### Task 3: Roles, permissions and site scoping

**Files:**
- Create: `apps/server/src/access.ts`
- Modify: `apps/server/src/app.ts` (mount `scopeMw`; filter list routes; set `themes.created_by`)
- Test: `apps/server/test/access.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Perm = "site.view" | "submissions.view" | "theme.edit" | "theme.deploy" | "site.manage" | "library.write" | "admin.users" | "admin.settings" | "admin.audit";
  export function createAccess(deps: { db }): {
    siteRole(p: Principal, siteId: string): "viewer"|"editor"|"manager"|null;   // owner/admin => "manager"
    can(p: Principal, perm: Perm, siteId?: string): boolean;                     // token scope "read" caps at site.view/submissions.view
    visibleSiteIds(p: Principal): string[];
    visibleThemeIds(p: Principal): string[];
    scopeMw: MiddlewareHandler;      // resolves site from the path, answers 404/403
    describe(p: Principal): { role: string; sites: { siteId: string; role: string }[]; perms: Perm[] };
  };
  ```
  The `scopeMw` route table (method class → perm) is the one place that decides access: `GET` anywhere under a scoped prefix → `site.view` (`/api/forms/:formId/submissions*` and `export.csv` → `submissions.view`); `POST|PUT|PATCH|DELETE` under `/api/themes/:id/**` → `theme.edit`, except `/deploy` → `theme.deploy` and `confirmReplace:true` → `site.manage`; under `/api/sites/:id/**` → `site.manage`, except audits/preview-data/missing reads. Library routes (`/api/assets`, `/api/images`, `/api/my-sections`, `/api/fonts`) → `library.write` for writes. `/api/integrations*`, `/api/users*`, `/api/settings/*`, `/api/audit*` (instance-wide) → admin perms.
- Consumes: `Principal`, tables from Task 1.

- [ ] **Step 1: Write failing tests**, using three users `owner`, `ed` (editor on site A), `vw` (viewer on A) and site B nobody granted: (a) `ed` GET `/api/sites` lists only A; (b) `ed` GET `/api/themes/<theme on B>` → 404 (not 403), likewise `/preview/home`, `/export.zip`, `/forms`, `/api/forms/<B form>/submissions`, `/api/audits/<B audit>`; (c) `vw` POST a command → 403; `vw` GET theme → 200; `vw` GET `/api/forms/<A form>/submissions` → 403; (d) `ed` deploy → 403, `ed` PATCH site credentials → 403, a `manager` grant allows both and `confirmReplace`; (e) unlinked theme created by `ed` is visible to `ed` and owner, 404 for `vw`; (f) read-scope token cannot POST anything; (g) `/f/:formId` and `/api/health` stay reachable without a session.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `access.ts` and mount `app.use("/api/*", access.scopeMw)` after `auth.middleware`. For list handlers (`/api/sites`, `/api/themes`, dashboard-driving routes, `/api/images` usage lists) filter with `visibleSiteIds`. `createThemeRecord` stamps `created_by` and requires `theme.edit` on the target site. Image-usage listings must not reveal other sites' theme names (filter the `usage` array).
- [ ] **Step 4: Run** the full suite; fix any existing test that implicitly relied on a single user by logging in as the owner.
- [ ] **Step 5: Commit** `feat: instance and per-site roles with a path-scoped permission middleware`.

---

### Task 4: User administration, invites and site grants

**Files:**
- Modify: `apps/server/src/users.ts`, `apps/server/src/app.ts` (routes)
- Test: `apps/server/test/users.test.ts`

**Interfaces:**
- Produces (all `admin.users`; `manager` may manage grants for their own site only):
  `GET /api/users` → `UserView[]` (`{id, username, displayName, role, status, methods: {password, totp, passkeys}, lastLogin, sites: {siteId, role}[]}`); `POST /api/users/invite` `{role, displayName?, grants:{siteId, role}[], expiresHours?}` → `{inviteUrl, expires}` shown once; `GET /api/invites/:token` (public) → `{role}`; `POST /api/invites/:token/accept` `{username, password}` → creates the user and a session; `PATCH /api/users/:id` `{role?, displayName?, status?}`; `PUT /api/users/:id/sites/:siteId` `{role}` and `DELETE` the same; `POST /api/users/:id/reset` → new invite link (clears password, TOTP, passkeys, revokes sessions); `DELETE /api/users/:id`.
  `lastOwnerGuard(db, change): void` throws `HttpError(409, "There must be at least one active owner")`.
- Consumes: `auth.revokeAll`, `access`.

- [ ] **Step 1: Write failing tests:** invite → accept creates an `invited→active` user with the granted sites; an invite token works once and expires; accepting with a taken username → 409; username is case-insensitive unique; an `admin` cannot create/modify/delete an `owner`, an `owner` can; demoting, disabling or deleting the **last** active owner → 409 for each of the three; disabling a user revokes their sessions and tokens immediately; changing a role revokes that user's sessions; deleting a user keeps their audit rows (name retained) and removes their sessions, tokens, passkeys, grants; a site `manager` can grant/revoke on their site only (403 on another site); `POST /api/account/delete` removes only the caller and is refused for the last owner, while `POST /api/account/erase` (owner only, re-auth, typed `DELETE`) wipes the instance as the old route did.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the routes and store functions. Invite and reset tokens are `newToken("gbi_")`, stored as `sha256`. Role/disable/delete/reset require `auth.requireRecentAuth`.
- [ ] **Step 4: Run** the suite — PASS.
- [ ] **Step 5: Commit** `feat: user admin with invite links, site grants and last-owner protection`.

---

### Task 5: Password + TOTP

**Files:**
- Create: `apps/server/src/totp.ts`
- Modify: `apps/server/src/auth.ts`, `apps/server/src/app.ts`
- Test: `apps/server/test/totp.test.ts`

**Interfaces:**
- Produces: `totpCode(secretBase32: string, step: number): string`; `verifyTotp(secretBase32: string, code: string, nowMs: number, lastStep: number | null): { ok: boolean; step: number }` (±1 step, rejects `step <= lastStep`); `otpauthUri(issuer: string, account: string, secretBase32: string): string`; `newRecoveryCodes(n = 10): string[]`.
  Routes: `POST /api/auth/totp/begin` → `{secret, otpauthUri, qrSvg}` (secret held server-side as `pending`); `POST /api/auth/totp/confirm` `{code}` → `{recoveryCodes}` (once) and enables TOTP; `DELETE /api/auth/totp` (re-auth); `POST /api/auth/recovery/regenerate` (re-auth) → new codes; login second step `POST /api/auth/login/mfa` `{challenge, code}` or `{challenge, recoveryCode}` → session.

- [ ] **Step 1: Write failing tests:** RFC 6238 vectors (secret `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ`, T=59 → `287082`); `verifyTotp` accepts the previous, current and next step, rejects two steps away, rejects a replay of the same step; enrolment flow end to end (begin, wrong code → 400, right code → 10 recovery codes, secret stored encrypted: `totp_secret_enc` matches `/^v1\./` and never appears in any response); login with password for a TOTP user returns `{mfaRequired:true, challenge}` and **no cookie**; the challenge expires after 5 minutes, works once, and is bound to the user; wrong code ×5 locks the challenge; a recovery code works once and is then rejected; password change does not disable TOTP; disabling TOTP needs recent auth.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `totp.ts` with `node:crypto` HMAC-SHA1 (no dependency) and `qrSvg` via the `qrcode` package (`npm i qrcode -w apps/server`). Persist `totp_last_step` on every successful verification. Recovery codes: store `sha256`, compare with `timingSafeEqual`.
- [ ] **Step 4: Run** the suite — PASS.
- [ ] **Step 5: Commit** `feat: optional TOTP second factor with single-use recovery codes`.

---

### Task 6: Passkeys

**Files:**
- Create: `apps/server/src/passkeys.ts`
- Modify: `apps/server/src/app.ts`, `package.json` (`npm i @simplewebauthn/server -w apps/server`)
- Test: `apps/server/test/passkeys.test.ts`

**Interfaces:**
- Produces: `rpConfig(env, publicUrl, requestHost): { rpId: string; origin: string; secure: boolean }` (`secure` false when the origin is plain http on a non-localhost host).
  Routes: `GET /api/auth/passkeys/status` (public) → `{available: boolean, reason?: string}`; `POST /api/auth/passkeys/register/options` and `/verify` (signed in; re-auth required to *add* a second one only when MFA exists); `GET /api/auth/passkeys`; `PATCH|DELETE /api/auth/passkeys/:id` (delete needs re-auth and refuses to remove the last sign-in method); public `POST /api/auth/passkeys/login/options` (discoverable, no username) and `/verify` → session with method `passkey`.
- Consumes: `login_challenges`, `auth.issueSession`.

- [ ] **Step 1: Write failing tests** using `@simplewebauthn/server` test helpers or a software authenticator stub: `rpConfig` marks `http://192.168.5.17:4747` as `secure:false` and `http://localhost:4747`/`https://x.example` as `secure:true`; `status` returns `available:false` with a reason for the plain-http case and registration endpoints answer 400 with that reason; registration verifies origin and rpId and rejects a wrong origin; the same credential cannot be registered twice; a login assertion with a **lower or equal** counter than stored is rejected (clone detection) unless the counter is 0 for both; an unknown credential, an expired or reused challenge → 401 with the uniform login error; a passkey login to a disabled user → 401; passkey login sets `method:'passkey'` and skips the TOTP step; removing the last method (no password, no other passkey) → 409.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `passkeys.ts` with `userVerification: "required"`, `residentKey: "required"`, `attestation: "none"`. Challenges live in `login_challenges` (5-minute expiry, single use). Allow `GHOSTBUILDER_RP_ID` and `GHOSTBUILDER_ORIGIN` overrides for reverse-proxy setups.
- [ ] **Step 4: Run** the suite — PASS.
- [ ] **Step 5: Commit** `feat: passkey registration and passwordless login with secure-context detection`.

---

### Task 7: Security policy and enforced enrolment

**Files:**
- Modify: `apps/server/src/auth.ts`, `apps/server/src/app.ts`
- Test: `apps/server/test/policy.test.ts`

**Interfaces:**
- Produces: kv-backed `SecurityPolicy { requireMfa: "none"|"admins"|"everyone"; allowPassword: boolean; sessionIdleMinutes: number; sessionAbsoluteDays: number; lockoutThreshold: number; lockoutMinutes: number; auditRetentionDays: number }` with defaults `none, true, 720, 7, 5, 15, 365`; `GET|PUT /api/settings/security` (`admin.settings`, `PUT` needs re-auth); `Principal` gains `needsEnrolment: boolean`, and the middleware answers 403 `{code:"mfa_enrolment_required"}` for everything except `/api/auth/*`.
- Rule: `allowPassword:false` is refused (409) unless **every** active user has a passkey; `requireMfa: everyone|admins` is refused (409) when no active owner has TOTP or a passkey (prevents a lock-out).

- [ ] **Step 1: Write failing tests:** with `requireMfa:'admins'` an admin with no factor gets 403 `mfa_enrolment_required` on `/api/sites` but can reach `/api/auth/totp/begin`; after confirming TOTP the same request succeeds; a plain `user` is unaffected; turning on `everyone` while the only owner has no factor → 409; `allowPassword:false` with one user lacking a passkey → 409; lockout threshold and session TTL changes take effect for new sessions; every policy change writes an audit row naming the changed keys, not values of secrets (there are none).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the policy reader (cached per request) and the enrolment gate in `auth.middleware`.
- [ ] **Step 4: Run** the suite — PASS.
- [ ] **Step 5: Commit** `feat: security policy with enforced MFA enrolment and lock-out guards`.

---

### Task 8: Per-user API tokens, REST and MCP

**Files:**
- Create: `apps/server/src/tokens.ts`
- Modify: `apps/server/src/app.ts`, `apps/server/src/tools.ts`, `apps/server/src/mcp.ts`
- Test: `apps/server/test/tokens.test.ts`

**Interfaces:**
- Produces: `GET /api/tokens` (own; owners/admins may add `?user=`), `POST /api/tokens` `{name, scope, expiresDays?}` → `{id, token}` once (re-auth), `DELETE /api/tokens/:id` (re-auth). Bearer tokens resolve to a `Principal{method:'token', tokenId, tokenScope}` acting as the token's user and capped by `scope`. `Tool` gains `needs: Perm` and `resource?: (args) => { siteId?: string; themeId?: string }`; `tools.run` is wrapped so a principal lacking the permission on the resolved site gets the same 404/403 as the REST routes. `POST /api/token/rotate` is kept as an alias that replaces the caller's token named "Default" (so existing clients and docs keep working).
- Consumes: `access.can`.

- [ ] **Step 1: Write failing tests:** the migrated legacy token still authenticates as the owner (`method:'token'`); a read-scope token can `list_sites`/`get_theme` but `edit_theme` → 403; an editor's token calling `get_theme` for a theme on a site they are **not** granted → 404 via both `/api/v1/tools/get_theme` and `/mcp` `tools/call`; `list_sites`/`list_themes` via tools return only visible ones; an expired or revoked token → 401 `Invalid API token`; `last_used` updates; token creation and revocation are audited with the token **name**, never the value; disabling the owning user kills the token; `tools/list` in `/mcp` still works for every principal.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Annotate every tool in `tools.ts` (`list_*`/`get_*` → `site.view`; `edit_theme`/`undo_theme` → `theme.edit`; `deploy_theme`, site-settings writes, `create_post`, `add_menu_link` → `theme.deploy` or `site.manage` as in Task 3's table). The `Services` interface methods take the `Principal` instead of `by: string`.
- [ ] **Step 4: Run** the suite; update `openapi.test.ts` expectations if the generated spec changes.
- [ ] **Step 5: Commit** `feat: per-user API tokens with scopes; permission-checked REST and MCP tools`.

---

### Task 9: Audit log v2

**Files:**
- Create: `apps/server/src/auditlog.ts`
- Modify: `apps/server/src/app.ts` (replace the `audit` helper's body; new routes; startup purge)
- Test: `apps/server/test/auditlog.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function chainHash(prev: string, row: { ts: number; actor: string; actor_user_id: string|null; action: string; detail: string|null; site_id: string|null; theme_id: string|null; outcome: string }): string;
  export function createAuditLog(deps: { db; kek; now?: () => number; stdout?: boolean }): {
    log(e: { actor: string; userId?: string; action: string; detail?: unknown; siteId?: string; themeId?: string; outcome?: "ok"|"denied"|"failed"; ip?: string; ua?: string }): void;
    query(p: Principal, f: { siteId?: string; userId?: string; action?: string; from?: number; to?: number; outcome?: string; before?: number; limit?: number }): { items: AuditItem[]; next: number | null };
    verify(): { ok: boolean; checked: number; brokenAt?: number };
    export(p: Principal, f, format: "csv"|"json"): string;
    purge(olderThanDays: number): number;
  };
  ```
  Routes: `GET /api/audit` (owner/admin all; supports the filters, cursor `before`), `GET /api/sites/:id/audit-log` (site `manager`: only rows with that `site_id`), `GET /api/auth/activity` (own rows), `GET /api/audit/verify` (owner/admin), `GET /api/audit/export?format=` (re-auth). The existing `audit(actor, action, detail)` helper keeps its signature and fills `actor_user_id`, `site_id`, `theme_id` from the request context where the detail carries `siteId`/`themeId`/`id`.
- Events added: `auth.login`, `auth.login.failed`, `auth.mfa.failed`, `auth.logout`, `auth.reauth`, `user.invited|accepted|role|disabled|enabled|deleted|reset`, `grant.set|removed`, `mfa.totp.enabled|disabled`, `passkey.added|removed`, `session.revoked`, `token.created|revoked`, `policy.changed`, plus **denied** access (`access.denied` with the permission and target id) rate-limited to one row per principal+target per minute.

- [ ] **Step 1: Write failing tests:** every login/denied/role change from Tasks 2–8 produces a row with the right `actor_user_id`, `site_id` and `outcome`; no row ever contains a password, TOTP code or secret, token value, invite token or full IP (assert on the JSON of all rows after a scripted session); rows chain — `verify()` is `ok`, and after `UPDATE audit SET action='x' WHERE id=2` it returns `{ok:false, brokenAt:2}`; a site manager's `/audit-log` never returns another site's rows; filters (`user`, `action` prefix, time range) and cursor paging return stable, non-overlapping pages; `purge(1)` deletes only old rows and the chain still verifies from the new first row (store a `anchor` kv with the removed tail hash); a user-agent with control characters or 10 000 characters is stored sanitised and ≤ 200 chars; `stdout:true` prints one JSON line per event.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `auditlog.ts` (canonical JSON = fixed key order). Hash the client IP with the existing `ip_salt` kv value (`sha256(salt+ip).slice(0,16)`). Start a daily purge timer in `createApp` using `auditRetentionDays` (`0` = keep forever) and enable the stdout sink with `GHOSTBUILDER_AUDIT_STDOUT=1`.
- [ ] **Step 3b:** Remove the old unauthenticated-style `GET /api/audit` list (last 200) in favour of the filtered one; keep the response shape of `items` compatible for the existing UI until Task 11.
- [ ] **Step 4: Run** the suite — PASS.
- [ ] **Step 5: Commit** `feat: structured, tamper-evident audit log with filters, export, retention and per-site visibility`.

---

### Task 10: Web — sign-in and account security

**Files:**
- Create: `apps/web/src/Login.tsx`, `apps/web/src/Security.tsx`
- Modify: `apps/web/src/App.tsx` (login gate, `Account` modal → link to Security), `apps/web/src/api.ts` (`me`, passkey helpers using `@simplewebauthn/browser`: `npm i @simplewebauthn/browser -w apps/web`)
- Test: `scripts/e2e-m40.cjs` (new, fresh-server script)

**Interfaces:**
- Consumes: Tasks 2, 5, 6, 8 routes. Produces components `<Login onDone/>`, `<Security me onClose/>`.

- [ ] **Step 1: Write the failing e2e** `e2e-m40.cjs` (header comment: fresh server on 4747): create the owner; open **Account security**; enrol TOTP (read the secret from the visible "Can't scan?" text, compute the code with the same RFC 6238 routine inline), see 10 recovery codes once; sign out; sign in → second-step screen → wrong code shows an error → right code lands on the dashboard; sign in with a recovery code; add a passkey using Chromium's CDP virtual authenticator (`WebAuthn.addVirtualAuthenticator`, `protocol:ctap2, transport:internal, hasResidentKey:true, hasUserVerification:true, isUserVerified:true`), sign out, **Sign in with a passkey** works without typing a username; list and remove sessions; assert the passkey button is replaced by the explanation when `status.available` is false (stub the route).
- [ ] **Step 2: Run** `NODE_PATH=… node scripts/e2e-m40.cjs` — expect FAIL.
- [ ] **Step 3: Implement** the screens: login (username/password, then code or recovery-code step with "Use a recovery code" toggle, plus **Sign in with a passkey**), Security page sections *Password*, *Two-step verification (authenticator app)*, *Passkeys* (add, rename, remove), *Recovery codes* (regenerate), *Active sessions* (revoke), *API tokens* (create with name/scope/expiry, shown once), *My activity* (own audit rows). A re-auth prompt component (`<Reauth onOk/>`) opens when a request answers `reauth_required` and retries on success. No secrets are kept in component state after display.
- [ ] **Step 4: Run** `npm run build:web`, then the e2e, then `npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat(web): sign-in with second step or passkey, and an account security page`.

---

### Task 11: Web — admin area

**Files:**
- Create: `apps/web/src/Admin.tsx`, `apps/web/src/AuditView.tsx`
- Modify: `apps/web/src/App.tsx` (an **Admin** button for owner/admin; per-site **Access** button for managers)
- Test: `scripts/e2e-m41.cjs` (fresh-server)

- [ ] **Step 1: Write the failing e2e** `e2e-m41.cjs`: as owner create two sites (mock Ghost URLs as in `e2e-m3.cjs`), invite an editor for site A and a viewer for site B (copy the invite link from the dialog), accept both invites in fresh browser contexts, assert the editor's dashboard lists only site A and its themes, assert the viewer opens a theme read-only (edit controls disabled, banner shown), assert the owner's **Audit log** shows `user.invited`, `user.accepted`, `grant.set` rows, filter by user and action, verify-chain button says "Chain intact", and exporting needs the re-auth prompt.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** Admin tabs: **Users** (table with role, methods icons, status, last sign-in; invite dialog with role and per-site role pickers; row actions: change role, disable/enable, reset sign-in, revoke sessions, delete), **Site access** (matrix users × sites with viewer/editor/manager/none selectors, also reachable per site for managers), **Security policy** (the Task 7 settings with plain-language warnings), **Audit log** (filters, paging, expandable detail, Verify chain, Export CSV/JSON). Destructive actions use the existing confirm pattern and surface 409 last-owner messages verbatim.
- [ ] **Step 4: Run** build, e2e, `npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat(web): admin area for users, site access, security policy and the audit log`.

---

### Task 12: Web — permission-aware editor and migration notices

**Files:**
- Modify: `apps/web/src/Editor.tsx`, `apps/web/src/App.tsx`, `apps/web/src/api.ts`, `apps/server/src/app.ts` (`ThemeView` gains `access: "viewer"|"editor"|"manager"`)
- Test: extend `scripts/e2e-m41.cjs`

- [ ] **Step 1: Extend the e2e:** a viewer sees no Deploy, no Images upload, no "Add section", no section delete/move buttons and no form submissions; an editor sees editing but Deploy is disabled with a tooltip "Ask a site manager to deploy"; a manager sees everything; the server still answers 403 if the hidden controls are forced (call the API from the page and assert).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** one `useAccess()` hook reading `view.access`; the top bar and left panel hide or disable controls from it; the dashboard hides **Remove**/**Edit** for non-managers. First sign-in after an upgrade shows a one-time banner for the owner: "Accounts are now supported. Your API token still works. Add people under Admin."
- [ ] **Step 4: Run** build, e2e, `npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat(web): read-only and limited editing by role, with upgrade notice`.

---

### Task 13: Documentation, requirements and guard-rail checks

**Files:**
- Modify: `docs/SPEC.md` (§4.1, FR-AC-01, FR-AC-04, FR-SEC-03, FR-SEC-04, NFR-01, NFR-04, the "single user" lines at 23/41/266/353), `docs/DEPLOY.md` (env `GHOSTBUILDER_RP_ID`, `GHOSTBUILDER_ORIGIN`, `GHOSTBUILDER_AUDIT_STDOUT`; HTTPS requirement for passkeys; backup note for the new tables; recovery if every owner is locked out via a documented CLI `npx tsx apps/server/src/main.ts --reset-owner <username>` that prints a one-time invite link), `docs/USER-GUIDE.md` (roles table, inviting people, setting up MFA and passkeys, reading the audit log), `docs/NFR-AUDIT.md`, `docs/ROADMAP.md`, `CLAUDE.md` (new modules, e2e scripts m40, m41).
- Modify: `apps/server/src/main.ts` (the `--reset-owner` flag)
- Test: `apps/server/test/resetowner.test.ts`, `apps/server/test/nfr.test.ts` (extend)

- [ ] **Step 1: Write failing tests:** `--reset-owner alice` on a DB where alice is a locked-out owner prints an invite URL, clears her password/TOTP/passkeys and revokes sessions, and writes an `auth.reset.cli` audit row with actor `cli`; for an unknown or non-owner username it exits non-zero without changes. In `nfr.test.ts`: a static check that no route registered in `app.ts` outside the public allow-list lacks the auth middleware (enumerate `app.routes`), and that every `/api/**` mutating route is covered by a `scopeMw` rule or an explicit admin guard (fail with the route path so a new route cannot ship unguarded).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the CLI flag and the route-coverage table in `access.ts` (`ROUTE_RULES` exported for the test), then write the docs. Revised FR text: *FR-AC-01 Accounts and sign-in* (multiple users; password, password + TOTP, or passkey; invite links, no email service); *FR-AC-06 Roles and site access*; *FR-SEC-04 Audit logging* (structured, per-site visibility, hash chain, retention, export).
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run`, then the e2e scripts `m1`, `m2`, `m3`, `m40`, `m41` on fresh servers — expect PASS.
- [ ] **Step 5: Commit** `docs: multi-account requirements, deployment notes, owner reset, route guard-rail test`.

---

## Self-Review

- **Spec coverage:** multiple accounts (T1, T4), roles and per-site access (T3, T4, T11, T12), password + MFA and passkey (T5, T6, T7, T10), logging (T9, T11), config/admin surface (T7, T11, T13), token model for REST/MCP (T8), upgrade path (T1, Review Focus). No gaps found.
- **Type consistency:** `Principal`, `Perm`, `Method`, `chainHash`, `requireRecentAuth` and `scopeMw` are defined in T2/T3/T9 and used under the same names later; `audit(actor, action, detail)` keeps its signature so existing handlers are untouched.
- **Review Focus coverage:** passkeys over http (T6 tests, T10 e2e), lock-out (T4, T7 tests), upgrade (T1 test, T8 legacy token test), IDOR (T3, T8 tests), second-factor edge cases (T5, T2 tests).
- **Proportion:** each task is signatures, tests and decisions; bodies are left to the implementer.
- **Open choices left to the implementer:** QR rendering details, exact table styling, the cache strategy for the policy reader.
