import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createFromTemplate, PAGE_TEMPLATE, PAGE_TYPES, registry, TEMPLATES } from "@ghost-editor/core";

/** NFR evidence that doesn't need a browser (see docs/NFR-AUDIT.md). */
const text = (v: string | Uint8Array | undefined) => (typeof v === "string" ? v : "");

describe("NFR-02 self-containment: a deployed theme renders without the editor", () => {
  it("no starter loads anything from another host at render time (no CDNs, fonts, trackers); forms are the only thing that talks to the editor and only when a public URL is set", () => {
    // google.com: only the "Get directions" anchor in Locations (a link the visitor clicks, never loaded).
    const OK = /^(www\.)?(schema\.org|w3\.org|ghost\.org|openstreetmap\.org|google\.com|twitter\.com|x\.com|linkedin\.com|facebook\.com|threads\.net|bsky\.app|reddit\.com|youtube-nocookie\.com|player\.vimeo\.com)$/;
    for (const tpl of TEMPLATES) {
      const files = buildTheme(createFromTemplate(tpl.id, "T", "t")).files; const hosts = new Set<string>();
      for (const [name, v] of files) if (/\.(hbs|css|js|json|yaml)$/.test(name)) for (const m of text(v).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts.add(m[1].toLowerCase());
      for (const h of hosts) expect(OK.test(h), `${tpl.id} references ${h}`).toBe(true);
      const html = [...files].filter(([n]) => n.endsWith(".hbs")).map(([, v]) => text(v)).join("\n");
      expect(html).not.toMatch(/<(script|link|img|iframe)\b[^>]*(src|href)="https?:\/\/(?!www\.(youtube-nocookie|openstreetmap)|player\.vimeo)/i); // nothing is fetched from elsewhere
    }
  });
});

describe("NFR-05 performance: images lazy-load and reserve their space", () => {
  const pagesWith = (type: string, page: any, settings: object = {}) => { let t = createFromTemplate("blank", "T", "t"); for (const s of [...t.pages[page as "home"]]) t = applyCommand(t, { op: "removeSection", page: page as any, id: s.id }); t = applyCommand(t, { op: "addSection", page, type, settings }); return buildTheme(t).files; };
  it("every <img> in every section either lazy-loads or is the single prioritised hero image, and has a size or a fixed aspect ratio so nothing jumps", () => {
    for (const def of registry.values()) {
      if (def.global) continue; const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
      const files = pagesWith(def.type, page, {}); const html = text(files.get(PAGE_TEMPLATE[page as "home"])); const css = text(files.get("assets/css/screen.css"));
      for (const m of html.matchAll(/<img\b[^>]*>/g)) {
        const tag = m[0]; const eager = /fetchpriority="high"/.test(tag);
        expect(/loading="lazy"/.test(tag) || eager, `${def.type}: ${tag.slice(0, 90)} should lazy-load`).toBe(true);
        const sized = /\bwidth="\d+"/.test(tag) && /\bheight="\d+"/.test(tag); const cls = /class="([^"]*)"/.exec(tag)?.[1].split(/\s+/).filter((c) => c.startsWith("gb-")) ?? [];
        const ratio = cls.some((c) => new RegExp(`\\.${c}[^{]*\\{[^}]*(aspect-ratio|[^-]height:\\d)`).test(css));
        expect(sized || ratio, `${def.type}: ${tag.slice(0, 90)} needs width/height or an aspect-ratio rule`).toBe(true);
      }
    }
  });
  it("only hero-style sections ask for high fetch priority (at most one image per section)", () => {
    for (const def of registry.values()) { if (def.global) continue; const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
      const html = text(pagesWith(def.type, page, { image: "https://example.com/a.png" }).get(PAGE_TEMPLATE[page as "home"])); expect((html.match(/fetchpriority="high"/g) ?? []).length, def.type).toBeLessThanOrEqual(1); }
  });
});

describe("NFR-06 compatibility: right-to-left", () => {
  it("every section's CSS uses logical properties, so an RTL theme mirrors without per-section fixes (lint)", () => {
    const BAD = /(?<![-\w])(margin|padding)-(left|right)\b|(?<![-\w])(left|right)\s*:|text-align\s*:\s*(left|right)|border-(left|right)\b|float\s*:\s*(left|right)/;
    for (const def of registry.values()) { const css = def.css ?? ""; const m = BAD.exec(css); expect(m, `${def.type}: ${m?.[0]}`).toBeNull(); }
  });
});

import { boot as bootAuth } from "./helpers.ts";
import { ruleFor } from "../src/access.ts";

describe("every route is guarded", () => {
  const PUBLIC = [/^\/api\/health$/, /^\/api\/auth\/(setup|setup-import|login|login\/mfa|status)$/, /^\/api\/auth\/passkeys\/(status|login\/(options|verify))$/, /^\/api\/invites\//];
  const routes = () => { const { app } = bootAuth(); return (app as any).routes as { method: string; path: string }[]; };
  const sample = (path: string) => path.replace(/:[A-Za-z]+\??/g, "x").replace(/\*/g, "x");
  it("has an access rule for every /api route, so a new route cannot ship unguarded", () => {
    const missing = routes().filter((r) => r.path.startsWith("/api/") && r.method !== "ALL" && !PUBLIC.some((p) => p.test(sample(r.path))) && !ruleFor(r.method, sample(r.path))).map((r) => `${r.method} ${r.path}`);
    expect([...new Set(missing)], "add a rule to ROUTE_RULES in access.ts").toEqual([]);
  });
  it("answers 401 to every non-public /api route and /mcp without a session", async () => {
    const { app } = bootAuth(); const bad: string[] = [];
    for (const r of (app as any).routes as { method: string; path: string }[]) {
      if (!(r.path.startsWith("/api/") || r.path === "/mcp") || r.method === "ALL" || PUBLIC.some((p) => p.test(sample(r.path)))) continue;
      const res = await app.request(sample(r.path), { method: r.method, headers: { "content-type": "application/json" }, body: ["GET", "HEAD", "OPTIONS"].includes(r.method) ? undefined : "{}" });
      if (res.status !== 401) bad.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    expect(bad).toEqual([]);
  });
});
