import { z } from "zod";
import { DesignSystem, MenuLink, PAGE_TYPES, Redirect, Theme, type PageType, type Section } from "./model.ts";
import { defaultsFor, getDef } from "./registry.ts";
import { menuUrl, newFormKey, uid } from "./util.ts";

const Page = z.enum(PAGE_TYPES);
export const Command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addSection"), page: Page, type: z.string(), index: z.number().int().min(0).optional(), settings: z.record(z.unknown()).optional(), id: z.string().optional() }),
  z.object({ op: z.literal("removeSection"), page: Page, id: z.string() }),
  z.object({ op: z.literal("moveSection"), page: Page, id: z.string(), index: z.number().int().min(0) }),
  z.object({ op: z.literal("duplicateSection"), page: Page, id: z.string() }),
  z.object({ op: z.literal("updateSection"), id: z.string(), settings: z.record(z.unknown()) }),
  z.object({ op: z.literal("updateDesign"), patch: z.record(z.unknown()) }),
  z.object({ op: z.literal("setString"), key: z.string().min(1).max(120), value: z.string().max(500) }),
  z.object({ op: z.literal("setMenu"), navigation: z.array(MenuLink).max(30), secondary: z.array(MenuLink).max(30).default([]) }),
  z.object({ op: z.literal("clearMenu") }),
  z.object({ op: z.literal("setArchive"), mode: z.enum(["own", "shared"]) }),
  z.object({ op: z.literal("setRedirects"), redirects: z.array(Redirect).max(500) }),
  z.object({ op: z.literal("rename"), name: z.string().min(1).max(80) }),
]);
export type Command = z.infer<typeof Command>;

function findSection(t: Theme, id: string): Section | undefined {
  if (t.header.id === id) return t.header;
  if (t.footer.id === id) return t.footer;
  for (const p of PAGE_TYPES) { const s = t.pages[p].find((x) => x.id === id); if (s) return s; }
}

/** Pure: returns a new, fully validated theme or throws. */
export function applyCommand(theme: Theme, raw: unknown): Theme {
  const cmd = Command.parse(raw);
  const t: Theme = structuredClone(theme);
  switch (cmd.op) {
    case "addSection": {
      const def = getDef(cmd.type);
      if (def.global) throw new Error(`"${cmd.type}" is a global section`);
      if (!def.pages.includes("*") && !def.pages.includes(cmd.page)) throw new Error(`"${cmd.type}" cannot be placed on "${cmd.page}" pages`);
      const settings = withFormKey(cmd.type, def.schema.parse({ ...(cmd.settings ?? {}) }));
      const list = t.pages[cmd.page];
      list.splice(Math.min(cmd.index ?? list.length, list.length), 0, { id: cmd.id ?? uid(), type: cmd.type, settings });
      break;
    }
    case "removeSection": {
      const list = t.pages[cmd.page]; const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      list.splice(i, 1); break;
    }
    case "moveSection": {
      const list = t.pages[cmd.page]; const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      const [s] = list.splice(i, 1); list.splice(Math.min(cmd.index, list.length), 0, s); break;
    }
    case "duplicateSection": {
      const list = t.pages[cmd.page]; const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new Error("Section not found");
      list.splice(i + 1, 0, { ...structuredClone(list[i]), id: uid(), settings: withFormKey(list[i].type, structuredClone(list[i].settings)) }); break;
    }
    case "updateSection": {
      const s = findSection(t, cmd.id); if (!s) throw new Error("Section not found");
      const { formId: _ignored, ...patch } = cmd.settings as Record<string, unknown>; // a form's key is not editable
      s.settings = getDef(s.type).schema.parse({ ...s.settings, ...patch }); break;
    }
    case "updateDesign": t.design = DesignSystem.parse({ ...t.design, ...cmd.patch }); break;
    case "setString": if (cmd.value.trim() === "") delete t.strings[cmd.key]; else t.strings[cmd.key] = cmd.value; break; // empty = back to the default wording
    case "setMenu": {
      const fix = (l: { label: string; url: string; dropdown?: boolean }[], which: string) => l.map((x, i) => { try { return { label: x.label.replace(/^[-–]\s+/, "") || x.label, url: menuUrl(x.url), dropdown: !!x.dropdown && i > 0 }; } catch (e) { throw new Error(`${which} link “${x.label || i + 1}”: ${(e as Error).message}`); } });
      t.menu = { navigation: fix(cmd.navigation, "Menu"), secondary: fix(cmd.secondary, "Footer") }; break;
    }
    case "clearMenu": t.menu = null; break;
    case "setArchive": t.archive = cmd.mode; break;
    case "setRedirects": {
      const seen = new Set<string>();
      for (const r of cmd.redirects) { if (seen.has(r.from)) throw new Error(`Duplicate redirect for ${r.from}`); seen.add(r.from); if (r.from === r.to) throw new Error(`Redirect ${r.from} points to itself`); }
      t.redirects = cmd.redirects; break;
    }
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
    posts: [feed({ title: "All posts" })],
    post: [mk("post-header"), mk("post-content")],
    page: [mk("post-header", { showTags: false, showAuthor: false }), mk("post-content", { showShare: false })],
    tag: [mk("archive-header"), feed()],
    author: [mk("archive-header"), feed()],
    error: [mk("not-found")],
  };
  return Theme.parse({ name, slug, design: DesignSystem.parse({}), header: mk("header"), footer: mk("footer"), pages, strings: {}, ghostSettings: ["brand_color"], menu: null, redirects: [] });
}
export { defaultsFor };
