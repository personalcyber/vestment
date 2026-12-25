import { z } from "zod";
import { CUSTOM_KEY, DesignSystem, MenuLink, PAGE_TYPES, isCustomPage, slugifyTemplate, Redirect, PageBg, Theme, type PageType, type Section } from "./model.ts";
import { ThemeBrief } from "./brief.ts";
import { defaultsFor, getDef } from "./registry.ts";
import { menuUrl, newFormKey, splitDropdown, uid } from "./util.ts";

const Page = z.union([z.enum(PAGE_TYPES), z.string().regex(CUSTOM_KEY)]);
export const Command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addSection"), page: Page, type: z.string(), index: z.number().int().min(0).optional(), settings: z.record(z.unknown()).optional(), id: z.string().optional() }),
  z.object({ op: z.literal("removeSection"), page: Page, id: z.string() }),
  z.object({ op: z.literal("moveSection"), page: Page, id: z.string(), index: z.number().int().min(0) }),
  z.object({ op: z.literal("duplicateSection"), page: Page, id: z.string() }),
  z.object({ op: z.literal("updateSection"), id: z.string(), settings: z.record(z.unknown()) }),
  z.object({ op: z.literal("updateDesign"), patch: z.record(z.unknown()) }),
  z.object({ op: z.literal("setString"), key: z.string().min(1).max(120), value: z.string().max(500) }),
  z.object({ op: z.literal("setMenu"), navigation: z.array(MenuLink).max(30), secondary: z.array(MenuLink).max(30).default([]), marker: z.enum(["-", ">", "|"]).optional() }),
  z.object({ op: z.literal("clearMenu") }),
  z.object({ op: z.literal("setArchive"), mode: z.enum(["own", "shared"]) }),
  z.object({ op: z.literal("setRedirects"), redirects: z.array(Redirect).max(500) }),
  z.object({ op: z.literal("setBrief"), brief: ThemeBrief.nullable() }),
  z.object({ op: z.literal("rename"), name: z.string().min(1).max(80) }),
  z.object({ op: z.literal("addTemplate"), name: z.string().trim().min(1).max(40) }),
  z.object({ op: z.literal("renameTemplate"), slug: z.string(), name: z.string().trim().min(1).max(40) }),
  z.object({ op: z.literal("removeTemplate"), slug: z.string() }),
  z.object({ op: z.literal("setPageBackground"), page: z.string(), background: PageBg.nullable() }),
  z.object({ op: z.literal("setTemplateBrand"), slug: z.string(), brand: z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/), z.literal("")]) }),
]);
export type Command = z.infer<typeof Command>;

function findSection(t: Theme, id: string): Section | undefined {
  if (t.header.id === id) return t.header;
  if (t.footer.id === id) return t.footer;
  for (const p of Object.keys(t.pages)) { const s = t.pages[p as "home"].find((x) => x.id === id); if (s) return s; }
}

function listFor(t: Theme, page: string): Section[] { const l = (t.pages as Record<string, Section[]>)[page]; if (!l) throw new Error(`There is no "${page}" page`); return l; }
/** Custom templates behave like Ghost pages for deciding which sections fit. */
const kindOf = (page: string): string => (isCustomPage(page) ? "page" : page);

/** Pure: returns a new, fully validated theme or throws. */
export function applyCommand(theme: Theme, raw: unknown): Theme {
  const cmd = Command.parse(raw);
  const t: Theme = structuredClone(theme);
  switch (cmd.op) {
    case "addSection": {
      const def = getDef(cmd.type);
      if (def.global) throw new Error(`"${cmd.type}" is a global section`);
      if (!def.pages.includes("*") && !def.pages.includes(kindOf(cmd.page) as "home")) throw new Error(`"${cmd.type}" cannot be placed on "${cmd.page}" pages`);
      const settings = withFormKey(cmd.type, def.schema.parse({ ...(cmd.settings ?? {}) }));
      const list = listFor(t, cmd.page);
      list.splice(Math.min(cmd.index ?? list.length, list.length), 0, { id: cmd.id ?? uid(), type: cmd.type, settings });
      break;
    }
    case "removeSection": {
      const list = listFor(t, cmd.page); const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      list.splice(i, 1); break;
    }
    case "moveSection": {
      const list = listFor(t, cmd.page); const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      const [s] = list.splice(i, 1); list.splice(Math.min(cmd.index, list.length), 0, s); break;
    }
    case "duplicateSection": {
      const list = listFor(t, cmd.page); const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      list.splice(i + 1, 0, { ...structuredClone(list[i]), id: uid(), settings: withFormKey(list[i].type, structuredClone(list[i].settings)) }); break;
    }
    case "updateSection": {
      const s = findSection(t, cmd.id); if (!s) throw new Error("Section not found");
      const { formId: _ignored, ...patch } = cmd.settings as Record<string, unknown>; // a form's key is not editable
      s.settings = getDef(s.type).schema.parse({ ...s.settings, ...patch }); break;
    }
    case "updateDesign": { // `seo` is merged key by key, so { seo: { blogPageMeta: true } } keeps the robots.txt and the other search settings
      const patch: Record<string, unknown> = { ...cmd.patch }; const sp = patch.seo;
      if (sp && typeof sp === "object" && !Array.isArray(sp)) patch.seo = { ...t.design.seo, ...(sp as object) };
      t.design = DesignSystem.parse({ ...t.design, ...patch }); break; }
    case "setString": if (cmd.value.trim() === "") delete t.strings[cmd.key]; else t.strings[cmd.key] = cmd.value; break; // empty = back to the default wording
    case "setMenu": {
      const fix = (l: { label: string; url: string; dropdown?: boolean }[], which: string) => l.map((x, i) => { try { return { label: splitDropdown(x.label).label || x.label, url: menuUrl(x.url), dropdown: !!x.dropdown && i > 0 }; } catch (e) { throw new Error(`${which} link “${x.label || i + 1}”: ${(e as Error).message}`); } });
      t.menu = { navigation: fix(cmd.navigation, "Menu"), secondary: fix(cmd.secondary, "Footer"), marker: cmd.marker ?? t.menu?.marker ?? "-" }; break;
    }
    case "clearMenu": t.menu = null; break;
    case "setArchive": t.archive = cmd.mode; break;
    case "setRedirects": {
      const seen = new Set<string>();
      for (const r of cmd.redirects) { if (seen.has(r.from)) throw new Error(`Duplicate redirect for ${r.from}`); seen.add(r.from); if (r.from === r.to) throw new Error(`Redirect ${r.from} points to itself`); }
      t.redirects = cmd.redirects; break;
    }
    case "addTemplate": {
      const taken = new Set(Object.keys(t.customTemplates)); let slug = slugifyTemplate(cmd.name), n = 2; const base = slug; while (taken.has(slug)) slug = `${base}-${n++}`.slice(0, 39);
      if (taken.size >= 12) throw new Error("At most 12 custom templates");
      (t.pages as Record<string, Section[]>)[`custom-${slug}`] = [mk("post-header", { showTags: false, showAuthor: false }), mk("post-content", { showShare: false })]; t.customTemplates[slug] = { name: cmd.name, brand: "" }; break;
    }
    case "renameTemplate": { const m = t.customTemplates[cmd.slug]; if (!m) throw new Error("Template not found"); m.name = cmd.name; break; }
    case "removeTemplate": { if (!t.customTemplates[cmd.slug]) throw new Error("Template not found"); delete t.customTemplates[cmd.slug]; delete (t.pages as Record<string, Section[]>)[`custom-${cmd.slug}`]; delete t.pageBackgrounds[`custom-${cmd.slug}`]; break; }
    case "setPageBackground": { if (!(cmd.page in t.pages)) throw new Error("Page not found"); if (cmd.background === null) delete t.pageBackgrounds[cmd.page]; else t.pageBackgrounds[cmd.page] = cmd.background; break; }
    case "setTemplateBrand": { const m = t.customTemplates[cmd.slug]; if (!m) throw new Error("Template not found"); m.brand = cmd.brand; break; }
    case "setBrief": if (cmd.brief) t.brief = cmd.brief; else delete t.brief; break;
    case "rename": t.name = cmd.name; break;
  }
  return Theme.parse(t);
}

/** Build a validated section (used by templates and tests). */
/** Sections with a public form key always get a fresh one: it can never be set by a caller, copied, or shared between sections. */
const withFormKey = (type: string, settings: Record<string, unknown>) => ("formId" in (getDef(type).schema as any).shape ? { ...settings, formId: newFormKey() } : settings);
export const mk = (type: string, settings: Record<string, unknown> = {}): Section => ({ id: uid(), type, settings: withFormKey(type, getDef(type).schema.parse(settings)) });

/** A starter theme that exercises every page type. */
export function createTheme(name: string, slug: string): Theme {
  const feed = (extra: Record<string, unknown> = {}) => mk("post-feed", extra);
  const pages: Record<PageType, Section[]> = {
    home: [mk("hero"), mk("features"), feed({ title: "Latest posts" }), mk("cta")],
    posts: [feed({ title: "All posts", titleLevel: 1 })],
    post: [mk("post-header"), mk("post-content")],
    page: [mk("post-header", { showTags: false, showAuthor: false }), mk("post-content", { showShare: false })],
    tag: [mk("archive-header"), feed()],
    author: [mk("archive-header"), feed()],
    error: [mk("not-found")],
  };
  return Theme.parse({ name, slug, design: DesignSystem.parse({}), header: mk("header"), footer: mk("footer"), pages, strings: {}, ghostSettings: ["brand_color"], menu: null, redirects: [] });
}
export { defaultsFor };
