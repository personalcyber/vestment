# NFR audit (M5)

What each non-functional requirement in the spec rests on, what checks it, and what is **not** proven. "Mock" means tested against stand-in servers written for the test, not the real service.

| Requirement | Evidence | Status | Not proven / caveats |
|---|---|---|---|
| **NFR-01 Portability** — single user, several sites, Node host or container, SQLite + local store | One process, `node:sqlite`, data folder (`docs/DEPLOY.md`). `Dockerfile` + `docker-compose.yml`. A production-mode start (`NODE_ENV=production HOST=0.0.0.0`, built web app, health check) was run by hand and answered 200 for `/api/health`, `/` and a deep link. | Partly proven | **The Docker image has never been built** (no Docker daemon was available). `node:sqlite` is experimental in Node 22. Nothing was run on another OS or CPU architecture. |
| **NFR-02 Self-containment** — a deployed theme renders without the editor | `apps/server/test/nfr.test.ts`: no starter references another host except Ghost/schema namespaces and share links, and loads nothing from elsewhere. Images are copied into the theme (library test). Fonts you upload ship inside the theme. | Proven for starters | Forms, waitlists, RSVP and the 404 report call the editor by design (and only when `GHOSTBUILDER_PUBLIC_URL` is set). Embeds you add (YouTube, Vimeo, OpenStreetMap, Calendly) contact their providers. Custom code injection is yours. |
| **NFR-03 Validity** — every emitted theme passes Ghost's validator | `apps/server/test/library.test.ts` runs **gscan** on every section on every page it allows, and on each feature (fonts, robots.txt, llms.txt, cookie banner, 404 beacon, minified output). The deploy pipeline validates before uploading. | Proven against gscan | gscan is Ghost's own checker, but a real Ghost version can still reject or behave differently at upload. No real deploy has been run. |
| **NFR-04 Security** — credentials encrypted, no key echo, audit log | AES-256-GCM with AAD, scrypt passwords, CSRF header, bearer token stored hashed, audit log without secret values; tests in `api`, `ai`, `audit`, `forms`, `images` suites assert keys never appear in responses or logs. Public endpoints (`/f/…`, `/e/missing`) are origin-checked, capped and rate-limited. | Proven by tests | No external security review or penetration test. Rate limits are per process, in memory. The preview sandbox and CSP are tested in a browser but not against hostile themes beyond the tests written. |
| **NFR-05 Performance** — lazy images, no layout shift, responsive editor during deploy | `nfr.test.ts`: every `<img>` in every section lazy-loads (or is the single prioritised hero) and has width/height or a fixed size/ratio. Real image dimensions are read at build time. Deploys run in the background (the browser checks keep editing during a deploy). CSS and JS are minified on deploy. | Proven for markup | **No Lighthouse or Core Web Vitals run was made on a real deployed site**; the speed-test feature exists but has only run against a mock. Image variants (WebP, srcset) are not generated: Ghost resizes images it hosts, ours are copied as uploaded. |
| **NFR-06 Compatibility** — phone/tablet/desktop, RTL, dark mode everywhere | `node scripts/sweep.cjs`: every section (with each background) and all eight starters on every page, at 360 / 768 / 1280 px, light and dark: no sideways scrolling, text contrast ≥ WCAG AA, controls ≥ 24 px, no script errors. RTL: a lint test forbids physical left/right CSS in sections; an RTL browser test covers layout and the lightbox. | Proven within the sweep's limits | The sweep checks computed colours only (text over images/gradients is skipped), uses Chromium only, and has no real content. The editor's Phone check runs the same checks on any theme at 390 px. No screen-reader or Safari/Firefox testing. Colours you choose yourself can still fail contrast; the editor does not warn yet. |
| **NFR-07 AI independence** — Ollama default, OpenRouter, agents, any OpenAI-compatible endpoint | Provider presets and a pluggable OpenAI-style client (mock-tested for tool calls, errors, key handling); MCP server over HTTP; REST for every tool. | Proven against mocks | **No real model, Ollama, OpenRouter, Claude Code or Hermes session was ever connected.** Vision features need a model that accepts images. |

## How to re-run the evidence

```bash
npm test                          # unit/API tests incl. gscan, NFR markup checks
node scripts/sweep.cjs            # all sections/starters x 3 sizes x light/dark (~10 minutes)
node scripts/e2e-m24.cjs          # and the other scripts/e2e-*.cjs (see README)
```

## What would close the gaps

1. Build and run the Docker image on a clean machine.
2. Deploy a theme to a throw-away Ghost site and run Lighthouse on it.
3. Connect a real Ollama and OpenRouter, run the assistant and the vision features.
4. Safari/Firefox pass and a screen-reader pass over the editor and a starter.
