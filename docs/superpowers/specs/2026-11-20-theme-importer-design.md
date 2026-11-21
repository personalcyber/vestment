# Theme importer (second editor or recovery) — short design

Status: awaiting approval. Size: a small project (a manifest in the zip, one importer route and tool, one panel, tests, docs).

## Intent and why
Stand up a second editor, or recover after the editor's data is lost, using only what is on a mapped Ghost site. If a theme built by GhostBuilder is installed on that site, the editor can fetch it and rebuild the full editable theme (sections, design settings, pictures) as a copy.

## Goals
- Every theme the editor deploys or exports carries a manifest, `ghostbuilder.json`, at the zip root: a format version, the theme model, and the metadata of the pictures it uses (alt text, credit).
- On a mapped site, a **Themes on this site** list shows each installed theme and whether it carries a manifest. **Import** creates a new editable theme (a copy) linked to that site, with its pictures restored.
- The site's Ghost settings (title, description, navigation, brand colour) are shown beside the import as a reference; the theme's own design settings come from the model.
- Works from the UI, the REST API and MCP through one tool in the registry (`import_site_theme`), like every other capability.

## Non-goals / anti-goals
- No credentials, tokens, API keys or session data in the manifest. The second editor uses its own site connection.
- No overwriting an existing theme, and no activating anything on the Ghost site. Import only creates a local copy.
- No reverse-engineering sections from generated HTML. A theme without a manifest says so and is not imported.
- Not a full editor backup: saved sections, history, forms submissions and users are out of scope.
- Failure to avoid: the manifest being served publicly (it must not live under `assets/`), or a hostile zip writing files, exhausting memory or smuggling a malformed model.

## Constraints
- Themes already live carry no manifest and cannot be imported. They become recoverable after one redeploy from the new editor. The panel and docs say this plainly.
- Downloading an installed theme depends on Ghost's Admin API (`GET /themes/:name/download/`); confirm it on the target Ghost version before building, and show a clear message if the site refuses.
- The manifest must hold the stored model, not the build-time version (calendar events are baked into a copy by `withCal`); previews never include it.
- The zip must still pass Ghost's validator (gscan) with the extra root file.

## Approaches considered
- **A. Manifest file in the theme zip, root level (chosen).** Ghost serves only `assets/` publicly, so a root file is readable only through the Admin API. The pictures already ship inside the zip by content hash, so restore reuses the same names.
- B. Model kept in Ghost as content (hidden page or code injection): survives theme changes but puts configuration into public-facing content and adds moving parts.
- C. A separate backup file from the editor: independent of Ghost, but not "get it from the site", and useless if never taken.

## Design
**Manifest.** `buildTheme` gains an option to add `ghostbuilder.json` (deploy and export only). Content: `{ format: 1, generator, theme: <stored model>, images: { "<hash>.<ext>": { alt, credit } } }`. Importer reads `format` and refuses newer versions with a clear message.

**Server.**
- `GET /api/sites/:id/themes`: lists the site's installed themes (existing `ghost.themes`) and marks each importable once its zip has been inspected.
- `POST /api/sites/:id/themes/import` `{ name }`: downloads the zip, reads `ghostbuilder.json` (size-capped, no path traversal, entries bounded), validates `theme` with the `Theme` schema, writes the pictures into the asset store under the same hashes (magic-byte checked with `imageInfo`, SVG refused as elsewhere), creates the theme linked to the site, returns it. A name clash gets a numeric suffix.
- Tool `import_site_theme` in `tools.ts` (+ `TOOL_EXAMPLES` entry); an `ROUTE_RULES` entry for each new route (editors and above; viewers refused).
- Audit log entry `theme.imported`.

**Editor UI.** In the site screen, a **Themes on this site** panel: name, active badge, importable / "no manifest, redeploy from the editor that built it", **Import** button, and the site settings reference.

**Tests.** Core: manifest round trip (build, read, parse), hostile and oversize zips, unknown format version, no manifest. Server: import creates a copy with pictures restored by hash, permission rule enforced, name clash handled, nothing activated on the mock Ghost. Library: gscan passes with the manifest. Browser check against the mock Ghost.

## Left to the builder
Exact panel layout and wording, the size and entry limits (suggest 50 MB, 5,000 entries), how the listing inspects each theme cheaply (download on demand versus caching), and the manifest field names beyond those above.
