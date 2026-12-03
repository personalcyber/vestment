import type { Hono } from "hono";
import { PAGE_TYPES, TEMPLATES, buildTheme, createFromTemplate, renderPage, templateInfos, type Files, type PageType, type Theme } from "@ghost-editor/core";
import { fail } from "./errors.ts";

/** The starter-template gallery: the list, and a rendered preview of each starter page (thumbnails render the real theme output, built once and cached). */
export function mountTemplateRoutes(d: { app: Hono }) {
  const { app } = d;
  // ---------- starter templates (gallery thumbnails render the real theme output) ----------
  const tplBuilt = new Map<string, { doc: Theme; files: Files }>();
  const tpl = (id: string) => {
    if (!TEMPLATES.some((t) => t.id === id)) return fail(404, "Unknown template");
    let b = tplBuilt.get(id);
    if (!b) { const doc = createFromTemplate(id, "Preview", "preview"); b = { doc, files: buildTheme(doc).files }; tplBuilt.set(id, b); }
    return b;
  };
  app.get("/api/templates", (c) => c.json(templateInfos()));
  app.get("/api/templates/:id/preview/:page", (c) => {
    const { doc, files } = tpl(c.req.param("id")); const page = c.req.param("page") as PageType;
    if (!PAGE_TYPES.includes(page)) return fail(404, "Unknown page type");
    // Thumbnails are static pictures: drop executable scripts (JSON-LD data blocks are kept).
    const html = renderPage(doc, page, { files, assetBase: `/api/templates/${c.req.param("id")}/preview-assets/` }).replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, "");
    return c.html(html, 200, { "Content-Security-Policy": "default-src 'none'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data: https:; media-src 'self' https:" });
  });
  app.get("/api/templates/:id/preview-assets/*", (c) => {
    const f = tpl(c.req.param("id")).files.get(`assets/${c.req.path.split("/preview-assets/")[1] ?? ""}`);
    if (typeof f !== "string") return c.text("Not found", 404);
    return new Response(f, { headers: { "Content-Type": c.req.path.endsWith(".css") ? "text/css" : "text/javascript", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  });
}
