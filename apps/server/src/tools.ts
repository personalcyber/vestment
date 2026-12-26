import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Command, BRIEF_AREAS, BriefAreaValue } from "@ghost-editor/core";

/** What the tools can do. Implemented by the app on top of the same code the editor UI uses. */
export interface Services {
  listSites(): unknown[];
  listThemes(): unknown[];
  listTemplates(): unknown[];
  listSectionTypes(type?: string): unknown;
  applyTemplate(templateId: string, siteId: string, name: string | undefined, by: string): unknown;
  saveAsTemplate(themeId: string, name: string, by: string): unknown;
  createTheme(name: string, siteId: string | undefined, template: string, by: string): { id: string; theme: unknown };
  getTheme(id: string): unknown;
  /** The theme's brief with what is still missing (FR-AI-06). `brief` is null for a theme made by hand. */
  getBrief(id: string): unknown;
  /** Start an interview on a new AI-made theme (or skip it) and return the brief state. */
  startBrief(id: string, skipQuestions: boolean, by: string): unknown;
  updateBrief(id: string, input: { areas?: Record<string, unknown>; confidence?: number; direction?: string; assumptions?: string[]; approve?: boolean; skipQuestions?: boolean }, by: string): unknown;
  /** Throws while the theme has a brief that is not approved, so nothing is built before the interview is done. */
  assertBuildable(id: string): void;
  qualityCheck(id: string): unknown;
  applyCommands(id: string, commands: unknown[], by: string): unknown;
  undo(id: string): unknown;
  validate(id: string): Promise<unknown>;
  deploy(id: string, o: { siteId?: string; activate: boolean; confirmReplace: boolean; applyRoutes?: boolean; createPages?: boolean }, by: string): Promise<unknown>;
  runAudit(siteId: string, by: string): Promise<unknown>;
  runSpeedTest(siteId: string, strategy: "mobile" | "desktop"): Promise<unknown>;
  listMissingPages(siteId: string): unknown;
  getSiteMenu(siteId: string): Promise<unknown>;
  listSiteThemes(siteId: string): Promise<unknown>;
  importSiteTheme(siteId: string, name: string, by: string): Promise<unknown>;
  getSiteSettings(siteId: string): Promise<unknown>;
  getBlogPageMeta(siteId: string): Promise<unknown>;
  setBlogPageMeta(siteId: string, input: { title?: string; description?: string }, by: string): Promise<unknown>;
  updateSiteSettings(siteId: string, patch: Record<string, unknown>, by: string): Promise<unknown>;
  addMenuLink(siteId: string, link: { label: string; url: string; secondary?: boolean; dropdown?: boolean }, by: string): Promise<unknown>;
  createPost(siteId: string, p: { title: string; html: string; tags?: string[] }, by: string): Promise<unknown>;
  getSmtp(siteId?: string): unknown;
  updateSmtp(input: unknown, by: string, siteId?: string): unknown;
  sendTestEmail(to: string, by: string, siteId?: string): Promise<unknown>;
  getSlack(siteId: string): unknown;
  updateSlack(input: unknown, by: string, siteId: string): unknown;
  sendTestSlack(by: string, siteId: string): Promise<unknown>;
  getMattermost(siteId: string): unknown;
  updateMattermost(input: unknown, by: string, siteId: string): unknown;
  sendTestMattermost(by: string, siteId: string): Promise<unknown>;
  getDigest(): unknown;
  updateDigest(input: unknown, by: string): unknown;
  sendDigestNow(): Promise<unknown>;
  searchPhotos(a: { q: string; page: number; orientation?: "landscape" | "portrait" | "square"; color?: string }): Promise<unknown>;
  searchLogos(q: string): Promise<unknown>;
  listGhostImages(siteId: string, q: string | undefined): Promise<unknown>;
  listImages(q: string | undefined): unknown;
  importImage(a: Record<string, unknown>, by: string): Promise<unknown>;
  listForms(themeId: string): unknown;
  listFormEntries(formId: string, o: { status?: string; limit?: number; offset?: number }): unknown;
  markEntrySpam(formId: string, entryId: string, by: string): unknown;
  markEntryNotSpam(formId: string, entryId: string, by: string): unknown;
  updateFormEntry(formId: string, entryId: string, patch: { stage?: unknown; assignee?: unknown; dueAt?: unknown; priority?: unknown }, by: string): unknown;
  addFormEntryNote(formId: string, entryId: string, body: string, by: string): unknown;
  deleteFormEntry(formId: string, entryId: string, by: string): unknown;
  clearFormSpam(formId: string, by: string): unknown;
  getIntegrationsStatus(): unknown;
  getThemeScreenshot(themeId: string, o: { page: string; device: "phone" | "tablet" | "desktop"; scale: 1 | 2; dark: boolean; full: boolean }, by: string): Promise<{ mimeType: string; base64: string }>;
  listThemeVersions(themeId: string): unknown;
  restoreThemeVersion(themeId: string, versionId: string, by: string): unknown;
  listMySections(): unknown;
  saveMySection(name: string, themeId: string, sectionId: string, by: string): unknown;
  addMySectionToTheme(themeId: string, a: { mySectionId: string; page: string; index?: number }, by: string): unknown;
  getDonationsStatus(siteId: string): Promise<unknown>;
}

/** A tool result that is a picture: MCP clients get an image block; text-only callers get just the note. */
export type ToolImage = { __image: { mimeType: string; data: string }; note: string };
export const isToolImage = (r: unknown): r is ToolImage => !!r && typeof r === "object" && "__image" in (r as object);

export interface Tool {
  name: string;
  description: string;
  schema: z.ZodObject<any>;
  /** MCP annotations: does it change anything / is it hard to reverse. */
  readOnly: boolean;
  destructive: boolean;
  run(args: any, by: string): Promise<unknown> | unknown;
}

const themeId = z.string().min(1).describe("Theme id from list_themes");
const formId = z.string().min(1).describe("Form id (f_…) from list_forms");
const entryId = z.string().min(1).describe("Entry id from list_form_entries");
const siteId = z.string().min(1).describe("Site id from list_sites");

/** The one tool registry shared by the MCP server and the in-app assistant. */
export function buildTools(svc: Services): Tool[] {
  const t = (x: Tool) => x;
  return [
    t({
      name: "search_photos", description: "Search free stock photos on the providers configured under Integrations (Unsplash and/or Pexels, results interleaved). Each result carries what import_image needs (provider, url, author, sourceUrl, downloadLocation). Photos are not usable on a theme until imported with import_image. Provider problems come back in `errors`; one failing provider does not hide the other's results.",
      schema: z.object({ q: z.string().trim().min(1).max(100), page: z.number().int().min(1).max(50).default(1), orientation: z.enum(["landscape", "portrait", "square"]).optional(), color: z.string().max(20).optional() }), readOnly: true, destructive: false, run: (a) => svc.searchPhotos(a),
    }),
    t({ name: "search_logos", description: "Find company logos by name or website address through Logo.dev (needs its keys under Integrations; a pasted domain like example.com works with the publishable key alone). Import a result with import_image provider \"logodev\".", schema: z.object({ q: z.string().trim().min(1).max(100) }), readOnly: true, destructive: false, run: (a) => svc.searchLogos(a.q) }),
    t({ name: "list_ghost_images", description: "Pictures already on a Ghost site (post and page images, tags, authors, site logo/icon/cover), each with where it is used. Ghost has no media-library listing, so this is gathered from the content that uses them. Import one with import_image provider \"ghost\" before using it in a theme.", schema: z.object({ siteId, q: z.string().max(100).optional().describe("Only pictures whose location, alt text or address contains this") }), readOnly: true, destructive: false, run: (a) => svc.listGhostImages(a.siteId, a.q) }),
    t({ name: "list_images", description: "The editor's own image library (already imported or uploaded pictures), newest first. Each has `ref` (asset:<file>), alt text, credit and size; use `ref` as the value of an image setting in edit_theme. Optional `q` filters by alt text, credit or source.", schema: z.object({ q: z.string().max(100).optional() }), readOnly: true, destructive: false, run: (a) => svc.listImages(a.q) }),
    t({
      name: "import_image", description: "Copy a picture into the editor's image library so it travels with the theme, and return its `ref` (asset:<file>) for edit_theme settings. provider \"unsplash\"/\"pexels\": pass url, author, sourceUrl (and downloadLocation for Unsplash) from search_photos. \"logodev\": pass domain (optionally greyscale, dark). \"ghost\": pass siteId and url from list_ghost_images. Same checks as the editor: allowed hosts only, png/jpeg/gif/webp, resized, 10 MB max. Rate limited per caller.",
      schema: z.object({ provider: z.enum(["unsplash", "pexels", "logodev", "ghost"]), url: z.string().url().optional(), domain: z.string().max(253).optional(), siteId: z.string().optional(), alt: z.string().max(300).optional(), author: z.string().max(100).optional(), sourceUrl: z.string().max(500).optional(), downloadLocation: z.string().url().optional(), greyscale: z.boolean().optional(), dark: z.boolean().optional() }), readOnly: false, destructive: false,
      run: (a, by) => svc.importImage(a, by),
    }),
    t({ name: "list_forms", description: "The forms, contact, waitlist, RSVP, reservation and similar sections in a theme, with their form id, type, title, how many entries each has and how many are in the spam folder (waitlists also show unconfirmed signups). Use the formId with list_form_entries. Read-only.", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.listForms(a.themeId) }),
    t({
      name: "list_form_entries", description: "What visitors sent through one form, newest first, including waitlist signups (with position and Ghost member status). status \"ok\" (default) is the inbox, \"spam\" is the spam folder, where each entry also says why it was flagged. Entries contain visitors' personal data: show only what the task needs. Read-only.",
      schema: z.object({ formId, status: z.enum(["ok", "spam"]).default("ok"), limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).default(0) }), readOnly: true, destructive: false,
      run: (a) => svc.listFormEntries(a.formId, { status: a.status, limit: a.limit, offset: a.offset }),
    }),
    t({ name: "mark_entry_spam", description: "Move one form entry to the spam folder. Nothing is deleted; undo it with mark_entry_not_spam.", schema: z.object({ formId, entryId }), readOnly: false, destructive: false, run: (a, by) => svc.markEntrySpam(a.formId, a.entryId, by) }),
    t({ name: "mark_entry_not_spam", description: "Move one entry from the spam folder back to the form's inbox.", schema: z.object({ formId, entryId }), readOnly: false, destructive: false, run: (a, by) => svc.markEntryNotSpam(a.formId, a.entryId, by) }),
    t({
      name: "update_form_entry", description: "Track follow-up on one form entry (the Board in the editor's Form entries page). stage is new, contacted, in_progress, waiting or done; priority is low, normal or high; assigneeId is a user id from the form's assignable people (null clears); dueAt is a date such as 2026-01-31 (null clears). Only the fields you pass change.",
      schema: z.object({ formId, entryId, stage: z.enum(["new", "contacted", "in_progress", "waiting", "done"]).optional(), priority: z.enum(["low", "normal", "high"]).optional(), assigneeId: z.string().nullable().optional(), dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }), readOnly: false, destructive: false,
      run: (a, by) => svc.updateFormEntry(a.formId, a.entryId, { stage: a.stage, priority: a.priority, assignee: a.assigneeId, dueAt: a.dueAt === undefined ? undefined : a.dueAt === null ? null : Date.parse(`${a.dueAt}T12:00:00Z`) }, by),
    }),
    t({ name: "add_form_entry_note", description: "Add an internal note (up to 2000 characters) to one form entry, for example what was said to the visitor. Visitors never see it.", schema: z.object({ formId, entryId, body: z.string().min(1).max(2000) }), readOnly: false, destructive: false, run: (a, by) => svc.addFormEntryNote(a.formId, a.entryId, a.body, by) }),
    t({ name: "delete_form_entry", description: "Permanently delete one form entry. This cannot be undone.", schema: z.object({ formId, entryId }), readOnly: false, destructive: true, run: (a, by) => svc.deleteFormEntry(a.formId, a.entryId, by) }),
    t({ name: "clear_form_spam", description: "Permanently delete every entry in a form's spam folder and say how many were removed. Look at them with list_form_entries (status spam) first. This cannot be undone.", schema: z.object({ formId }), readOnly: false, destructive: true, run: (a, by) => svc.clearFormSpam(a.formId, by) }),
    t({ name: "get_integrations_status", description: "Which Integrations keys are saved (Unsplash, Pexels, Logo.dev, Turnstile and hCaptcha site and secret keys) and the site-wide CAPTCHA default. Never returns a key. Use it to see why search_photos or a form's CAPTCHA choice does not work. Owner or admin only. Read-only.", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.getIntegrationsStatus() }),
    t({
      name: "get_theme_screenshot", description: "A picture of one page of a theme as the editor renders it, so you can see the result of an edit. Needs Chromium on the server; without it the tool says so. Phone by default; scale 1 keeps the picture small.",
      schema: z.object({ themeId, page: z.string().max(60).default("home").describe("Page type such as home, post, page, tag, author, or custom-<slug>"), device: z.enum(["phone", "tablet", "desktop"]).default("phone"), scale: z.union([z.literal(1), z.literal(2)]).default(1), dark: z.boolean().default(false), full: z.boolean().default(false).describe("The whole page instead of the first screen") }), readOnly: true, destructive: false,
      run: async (a, by) => { const r = await svc.getThemeScreenshot(a.themeId, { page: a.page, device: a.device, scale: a.scale, dark: a.dark, full: a.full }, by); return { __image: { mimeType: r.mimeType, data: r.base64 }, note: `Screenshot of ${a.page} (${a.device}${a.dark ? ", dark" : ""}${a.full ? ", full page" : ""})` } satisfies ToolImage; },
    }),
    t({ name: "list_theme_versions", description: "The saved versions of a theme (manual saves, one before each deploy, daily), newest first, with id, kind, label and time. Read-only.", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.listThemeVersions(a.themeId) }),
    t({ name: "restore_theme_version", description: "Put a saved version of a theme back as its current design. It is one new step, so undo_theme returns to what was there before. Nothing is deployed.", schema: z.object({ themeId, versionId: z.string().min(1).describe("Version id from list_theme_versions") }), readOnly: false, destructive: false, run: (a, by) => svc.restoreThemeVersion(a.themeId, a.versionId, by) }),
    t({ name: "list_my_sections", description: "The Wardrobe: sections saved for reuse in any theme (id, name, section type, settings). Read-only.", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listMySections() }),
    t({ name: "save_my_section", description: "Save a section of a theme to the Wardrobe under a name, so it can be added to other themes with add_my_section_to_theme. Header and footer cannot be saved. Needs picture-library rights.", schema: z.object({ name: z.string().trim().min(1).max(80), themeId, sectionId: z.string().min(1).describe("Section id from get_theme") }), readOnly: false, destructive: false, run: (a, by) => svc.saveMySection(a.name, a.themeId, a.sectionId, by) }),
    t({ name: "add_my_section_to_theme", description: "Add a Wardrobe section to a page of a theme (one undo step). Forms get a fresh form id, so entries are never shared with the original.", schema: z.object({ themeId, mySectionId: z.string().min(1).describe("Id from list_my_sections"), page: z.string().min(1).max(60), index: z.number().int().min(0).optional().describe("Position on the page; the end when left out") }), readOnly: false, destructive: false, run: (a, by) => svc.addMySectionToTheme(a.themeId, { mySectionId: a.mySectionId, page: a.page, index: a.index }, by) }),
    t({ name: "get_donations_status", description: "Whether a connected Ghost site can take Ghost's own tips and donations: Stripe connected and Tips and donations on. true / false, or null when Ghost did not say. Check it before using the Donations section's Ghost mode. Read-only.", schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.getDonationsStatus(a.siteId) }),
    t({ name: "list_sites", description: "List the connected Ghost sites (no credentials are ever returned).", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listSites() }),
    t({ name: "list_themes", description: "List the themes being edited, with the site each is linked to and where it is live.", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listThemes() }),
    t({ name: "list_templates", description: "List starter templates usable with create_theme (id, name, description).", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listTemplates() }),
    t({ name: "list_section_types", description: "Without arguments: list every section type (type, label, category, pages, and the names of its own settings). With `type`: the full definition of that one section — every setting with its kind, allowed options and list-item fields, including the layout settings shared by all page sections. Call it with `type` before adding or editing a section.", schema: z.object({ type: z.string().max(40).optional().describe("A section type, e.g. \"hero\"") }), readOnly: true, destructive: false, run: (a) => svc.listSectionTypes(a.type) }),
    t({
      name: "create_theme", description: "Create a new theme from a starter (use \"blank\" to start from scratch). Without siteId it is a template; with siteId it is that site's own theme. The new theme starts with an EMPTY BRIEF and edit_theme is refused until the brief is approved: interview the person first (see get_theme_brief), or pass skipQuestions: true when they said to skip the questions (your assumptions are then recorded and must be reported).",
      schema: z.object({ name: z.string().min(1).max(80), template: z.string().default("starter"), siteId: siteId.optional(), skipQuestions: z.boolean().default(false).describe("Only when the person asked to skip the interview") }), readOnly: false, destructive: false,
      run: (a, by) => { const r = svc.createTheme(a.name, a.siteId, a.template, by); return { id: r.id, theme: r.theme, brief: svc.startBrief(r.id, a.skipQuestions, by) }; },
    }),
    t({ name: "get_theme_brief", description: "Read a theme's brief: what the person wants (purpose, content, voice, look, real content, constraints), your confidence per area, the approval state, and `missing`: what is still needed before it counts as ready (every required area filled and confidence at or above the server threshold, default 0.8). A theme made by hand has no brief (brief: null).", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.getBrief(a.themeId) }),
    t({
      name: "update_theme_brief",
      description: "Record what you learned while interviewing the person. Ask 2 to 4 questions at a time, skip what you can look up (the connected site's title, description and menu), and never invent content. `areas` sets areas by name with a value, your confidence 0 to 1 and a source (asked, looked-up, assumed); `confidence` is your overall confidence. When the brief is ready, show the person a one-screen summary and a direction (palette, fonts, pages, section plan, saved in `direction`), and call again with approve: true once they agree: that unlocks edit_theme. If they say to skip the questions, use skipQuestions: true: the gaps are recorded as assumptions that you must list in your final report.",
      schema: z.object({ themeId, areas: z.object(Object.fromEntries(BRIEF_AREAS.map((k) => [k, BriefAreaValue.optional()])) as any).partial().optional(), confidence: z.number().min(0).max(1).optional(), direction: z.string().max(4000).optional(), assumptions: z.array(z.string().max(500)).max(40).optional(), approve: z.boolean().default(false), skipQuestions: z.boolean().default(false) }), readOnly: false, destructive: false,
      run: (a, by) => svc.updateBrief(a.themeId, a, by),
    }),
    t({ name: "check_theme_quality", description: "Run the anti-generic check on a theme: filler copy (\"Welcome to our website\", \"Unlock the power of\", lorem ipsum), starter-shaped page order, runs of the same section, emoji as icons, too many fonts, unrelated accent colours, images not from the library, copy that does not use the brief's words, and low contrast. `blocking` findings must be fixed before you tell the person the theme is done; list any that remain. Read-only.", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.qualityCheck(a.themeId) }),
    t({
      name: "apply_template", description: "Apply a template (a theme with no site) to a site: makes the site its own copy of the template's current design. The template is never changed. Use list_themes to find templates (siteId null).",
      schema: z.object({ themeId, siteId, name: z.string().min(1).max(80).optional() }), readOnly: false, destructive: false,
      run: (a, by) => svc.applyTemplate(a.themeId, a.siteId, a.name, by),
    }),
    t({
      name: "save_as_template", description: "Save a site's theme as a new template: a copy of its current design with no site data. The site theme is not changed.",
      schema: z.object({ themeId, name: z.string().min(1).max(80) }), readOnly: false, destructive: false,
      run: (a, by) => svc.saveAsTemplate(a.themeId, a.name, by),
    }),
    t({ name: "get_theme", description: "Get a theme: design system, header, footer and the ordered sections of each page (id, type, settings).", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.getTheme(a.themeId) }),
    t({
      name: "edit_theme",
      description: "Apply one or more edit commands to a theme atomically (all or none; one undo step). Commands: addSection, removeSection, moveSection, duplicateSection, updateSection (merges settings), updateDesign (merges design tokens; `seo` merges key by key, e.g. {seo:{blogPageMeta:true}} gives the /blog/ listing its own search title once routes are applied on deploy), setString, rename, setMenu, clearMenu, setRedirects, setArchive, and custom page templates: addTemplate (name) creates a page called custom-<slug> that the section commands accept as `page`; renameTemplate, removeTemplate, setTemplateBrand (own accent colour). Section settings are validated; an invalid command rejects the whole batch with the reason. Almost every feature is a section setting changed with updateSection or given to addSection: form spam checks, entry caps and CAPTCHA (forms, contact, waitlist and the other form sections), the Ken Burns slideshow and other section backgrounds (the `background` setting), the Donations section styles and its Ghost mode, and the Donate widget in a post sidebar. Call list_section_types with a type to see its exact settings. To see the result use get_theme_screenshot; to go back use undo_theme or restore_theme_version.",
      schema: z.object({ themeId, commands: z.array(Command).min(1).max(50) }), readOnly: false, destructive: false,
      run: (a, by) => { svc.assertBuildable(a.themeId); return svc.applyCommands(a.themeId, a.commands, by); },
    }),
    t({ name: "undo_theme", description: "Undo the last edit to a theme.", schema: z.object({ themeId }), readOnly: false, destructive: false, run: (a) => svc.undo(a.themeId) }),
    t({ name: "validate_theme", description: "Run Ghost's own theme validator on the theme and report errors and warnings.", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.validate(a.themeId) }),
    t({
      name: "deploy_theme",
      description: "Deploy a theme to its Ghost site. If a different theme is live this fails with the live theme's name unless confirmReplace is true — only set that when the user has explicitly agreed to replace the live theme.",
      schema: z.object({ themeId, siteId: siteId.optional(), activate: z.boolean().default(true), confirmReplace: z.boolean().default(false), applyRoutes: z.boolean().default(false).describe("Also apply the theme's routes.yaml (adds /blog/). Replaces the site's routing settings; the old file is backed up. Only set when the user has agreed"), createPages: z.boolean().default(false).describe("Also create a published Ghost page for each custom template") }), readOnly: false, destructive: true,
      run: (a, by) => svc.deploy(a.themeId, { siteId: a.siteId, activate: a.activate, confirmReplace: a.confirmReplace, applyRoutes: a.applyRoutes, createPages: a.createPages }, by),
    }),
    t({
      name: "run_site_audit",
      description: "Crawl a connected Ghost site's public pages and report SEO problems (titles, descriptions, headings, alt text, broken links, sitemap, robots.txt). Issues are marked 'fix' or 'improve'. Read-only: it changes nothing on the site.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a, by) => svc.runAudit(a.siteId, by),
    }),
    t({
      name: "run_speed_test",
      description: "Measure a connected Ghost site's speed (Core Web Vitals: LCP, CLS, TBT, FCP, a score and the few fixes worth doing, in plain words). By default the server loads the site in its own browser, slowed to a phone connection, and nothing is sent to Google; an admin can switch to Google PageSpeed Insights. Takes up to a minute. Read-only.",
      schema: z.object({ siteId, strategy: z.enum(["mobile", "desktop"]).default("mobile") }), readOnly: true, destructive: false, run: (a) => svc.runSpeedTest(a.siteId, a.strategy),
    }),
    t({
      name: "list_missing_pages",
      description: "List addresses visitors asked a connected site for that don't exist (404s), most requested first, with how often and from which site they came. Only recorded once the site runs a theme deployed from this editor. Good candidates for redirects. Read-only.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.listMissingPages(a.siteId),
    }),
    t({
      name: "list_site_themes",
      description: "List the themes installed on a mapped Ghost site and say which carry a Vestment manifest and so can be imported (themes deployed by an older editor cannot until they are redeployed once). Read-only.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.listSiteThemes(a.siteId),
    }),
    t({
      name: "import_site_theme",
      description: "Import a theme installed on a mapped Ghost site as a new, editable copy linked to that site (sections, design settings and pictures; never credentials). Use for a second editor or recovery. Nothing is overwritten or activated on the site.",
      schema: z.object({ siteId, name: z.string().min(1).max(200).describe("The installed theme's name, from list_site_themes") }), readOnly: false, destructive: false, run: (a, by) => svc.importSiteTheme(a.siteId, a.name, by),
    }),
    t({
      name: "get_site_menu",
      description: "Read a Ghost site's live menus (main and footer). Dropdown links come back with dropdown: true (Ghost stores them as \"- Label\"). Read-only.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.getSiteMenu(a.siteId),
    }),
    t({
      name: "get_site_settings",
      description: "Read a Ghost site's title, description, accent colour, social handles and announcement bar. (Code injection is never returned.) Read-only.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.getSiteSettings(a.siteId),
    }),
    t({
      name: "update_site_settings",
      description: "Change a Ghost site's live settings right now: title, description, accent colour (#rrggbb), twitter handle, facebook page name, and the announcement bar (text, who sees it, background; empty text turns it off). Only send what should change. Code injection can't be changed this way.",
      schema: z.object({
        siteId, title: z.string().max(150).optional(), description: z.string().max(200).optional(), accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb").optional(),
        twitter: z.string().regex(/^(@?[A-Za-z0-9_]{1,15})?$/, "a handle like @name").optional(), facebook: z.string().regex(/^[A-Za-z0-9._-]{0,50}$/, "a page name, not a URL").optional(),
        announcement: z.object({ text: z.string().max(250), visibility: z.array(z.enum(["visitors", "free_members", "paid_members"])).max(3).default(["visitors"]), background: z.enum(["dark", "light", "accent"]).default("accent") }).optional(),
      }), readOnly: false, destructive: true,
      run: (a, by) => { const { siteId: sid, ...patch } = a; return svc.updateSiteSettings(sid, patch, by); },
    }),
    t({
      name: "get_blog_page_meta",
      description: "Read the search title and meta description of a Ghost site's /blog/ page (the published page with the slug blog), and whether the site's routes already bind /blog/ to it. Without that binding Ghost gives /blog/ the site title.",
      schema: z.object({ siteId }), readOnly: true, destructive: false,
      run: (a) => svc.getBlogPageMeta(a.siteId),
    }),
    t({
      name: "set_blog_page_meta",
      description: "Set the search title (10-60 characters) and meta description (50-160) of a Ghost site's /blog/ page right now. Creates the published page with the slug blog if it is missing; on an existing page it changes only those two fields (never the content) and publishes it if it was a draft. Empty values are refused, so nothing is ever cleared. The title shows on /blog/ only once the routes are applied with the theme's \"blog page title\" design setting on (edit_theme updateDesign: seo.blogPageMeta) and deploy_theme with applyRoutes.",
      schema: z.object({ siteId, title: z.string().min(10).max(60).optional(), description: z.string().min(50).max(160).optional() }), readOnly: false, destructive: true,
      run: (a, by) => svc.setBlogPageMeta(a.siteId, { title: a.title, description: a.description }, by),
    }),
    t({
      name: "add_menu_link",
      description: "Add one link to a Ghost site's live menu right now (not via a theme deploy). Set dropdown: true to nest it under the link above. Refuses unsafe addresses and duplicates. To change a theme's own managed menu use edit_theme with setMenu instead.",
      schema: z.object({ siteId, label: z.string().min(1).max(58), url: z.string().min(1).max(500), secondary: z.boolean().default(false), dropdown: z.boolean().default(false) }), readOnly: false, destructive: true,
      run: (a, by) => svc.addMenuLink(a.siteId, { label: a.label, url: a.url, secondary: a.secondary, dropdown: a.dropdown }, by),
    }),
    t({
      name: "create_post", description: "Create a DRAFT post on a Ghost site from HTML. It is never published or emailed from here: publish it, or send it as a newsletter, on the Ghost site.",
      schema: z.object({ siteId, title: z.string().min(1).max(255), html: z.string().max(2_000_000), publish: z.literal(false).optional(), tags: z.array(z.string().max(80)).max(20).optional() }).strict() /* publish:false was always valid and still is (it is the only behaviour); true is refused */, readOnly: false, destructive: true,
      run: (a, by) => svc.createPost(a.siteId, { title: a.title, html: a.html, tags: a.tags }, by),
    }),
    t({
      name: "get_smtp_settings", description: "The mail server notification email is sent through (host, port, security, user, from address, and whether a password is stored; never the password). Without siteId: the install-wide server (owner/admin only), or null when mail is not set up. With siteId: that site's choice (manager of the site, owner or admin): mode inherit (uses the install-wide server), own (settings shown) or off.",
      schema: z.object({ siteId: siteId.optional() }), readOnly: true, destructive: false, run: (a) => svc.getSmtp(a.siteId),
    }),
    t({
      name: "update_smtp_settings", description: "Set the mail server for notification email. Without siteId: the install-wide server (owner/admin only). With siteId: that site's own server (site manager, owner or admin), or mode \"off\" to send no notification email for the site. Leave `password` out to keep the stored one; send an empty string to remove it. Remove a site's own server (back to the install-wide one) in the editor or with DELETE /api/sites/:id/smtp. Use send_test_email afterwards to check it.",
      schema: z.object({ siteId: siteId.optional(), mode: z.enum(["own", "off"]).optional().describe("Only with siteId. \"off\" ignores the other fields"), host: z.string().max(253).optional(), port: z.number().int().min(1).max(65535).optional(), security: z.enum(["tls", "starttls", "none"]).optional().describe("tls = encrypted from the start (usually port 465), starttls (usually 587), none = unencrypted"), user: z.string().max(254).default(""), from: z.string().max(254).optional().describe("Address mail is sent from"), password: z.string().max(500).optional() }).strict(),
      readOnly: false, destructive: false, run: (a, by) => { const { siteId: sid, ...rest } = a; return svc.updateSmtp(rest, by, sid); },
    }),
    t({
      name: "send_test_email", description: "Send a short test message through the configured mail server to one address and report whether it was accepted. Without siteId: the install-wide server (owner/admin only). With siteId: the server that site's mail would use (its own, else the install-wide one).",
      schema: z.object({ to: z.string().min(3).max(254), siteId: siteId.optional() }), readOnly: false, destructive: false, run: (a, by) => svc.sendTestEmail(a.to, by, a.siteId),
    }),
    t({
      name: "get_slack_settings", description: "Whether a site has a Slack incoming webhook for form digests (site manager, owner or admin). Never returns the URL, only whether one is set and its last four characters.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.getSlack(a.siteId),
    }),
    t({
      name: "update_slack_settings", description: "Set the Slack incoming webhook URL a site's form digests are posted to (https://hooks.slack.com/services/T…/B…/…). Everyone in that Slack channel can read the digests, so keep the detail low. Remove the webhook in the editor or with DELETE /api/sites/:id/slack. Use send_test_slack afterwards to check it.",
      schema: z.object({ siteId, webhookUrl: z.string().min(10).max(300) }).strict(), readOnly: false, destructive: false, run: (a, by) => svc.updateSlack({ webhookUrl: a.webhookUrl }, by, a.siteId),
    }),
    t({
      name: "send_test_slack", description: "Post a short test message to a site's Slack webhook and report whether Slack accepted it.",
      schema: z.object({ siteId }), readOnly: false, destructive: false, run: (a, by) => svc.sendTestSlack(by, a.siteId),
    }),
    t({
      name: "get_mattermost_settings", description: "Whether a site has a Mattermost incoming webhook for form digests (site manager, owner or admin). Never returns the URL, only whether one is set and its last four characters.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a) => svc.getMattermost(a.siteId),
    }),
    t({
      name: "update_mattermost_settings", description: "Set the Mattermost incoming webhook URL a site's form digests are posted to (https://your-mattermost/hooks/<26 characters>). Addresses on private networks are refused unless the server sets VESTMENT_MATTERMOST_ALLOW_PRIVATE=1. Everyone in that Mattermost channel can read the digests, so keep the detail low. Remove the webhook in the editor or with DELETE /api/sites/:id/mattermost. Use send_test_mattermost afterwards to check it.",
      schema: z.object({ siteId, webhookUrl: z.string().min(10).max(300) }).strict(), readOnly: false, destructive: false, run: (a, by) => svc.updateMattermost({ webhookUrl: a.webhookUrl }, by, a.siteId),
    }),
    t({
      name: "send_test_mattermost", description: "Post a short test message to a site's Mattermost webhook and report whether Mattermost accepted it.",
      schema: z.object({ siteId }), readOnly: false, destructive: false, run: (a, by) => svc.sendTestMattermost(by, a.siteId),
    }),
    t({
      name: "get_digest_settings", description: "The caller's own form-submission digest: on/off, how often (hours: 1, 24 or 168), recipient, which sites and forms (null = all they may see), how much detail (counts, preview, full), last send and last error. Also lists the forms they may include.",
      schema: z.object({}), readOnly: true, destructive: false, run: () => svc.getDigest(),
    }),
    t({
      name: "update_digest_settings", description: "Change the caller's own form-submission digest email. Only submissions that arrive after it is switched on are reported; empty periods send nothing. Detail \"counts\" and \"preview\" (default) limit what visitors' data appears in the email; \"full\" includes every field.",
      schema: z.object({ enabled: z.boolean().optional(), everyHours: z.union([z.literal(1), z.literal(24), z.literal(168)]).optional(), recipient: z.string().max(254).optional(), siteIds: z.array(z.string()).nullable().optional(), formIds: z.array(z.string()).nullable().optional(), detail: z.enum(["counts", "preview", "full"]).optional(), channel: z.enum(["email", "slack", "mattermost", "both", "all"]).optional().describe("Where the digest goes: the recipient's email, the Slack or Mattermost channel of each site that has a webhook, both (email and Slack) or all (email, Slack and Mattermost)") }).strict(),
      readOnly: false, destructive: false, run: (a, by) => svc.updateDigest(a, by),
    }),
    t({
      name: "send_digest_now", description: "Send the caller's digest now instead of waiting. Reports whether it was sent, empty (nothing new, nothing sent) or failed.",
      schema: z.object({}), readOnly: false, destructive: false, run: () => svc.sendDigestNow(),
    }),
  ];
}

/** Tools the in-app assistant may use. It edits ONE theme (id bound by the server) and can never deploy or publish. */
export const ASSISTANT_TOOLS = ["get_theme", "get_theme_brief", "update_theme_brief", "check_theme_quality", "list_section_types", "edit_theme", "undo_theme", "validate_theme", "list_forms", "list_form_entries", "mark_entry_spam", "mark_entry_not_spam"];
/** Read-only extras offered only when the theme is linked to a site. */
export const ASSISTANT_SITE_TOOLS = ["run_site_audit", "run_speed_test", "list_missing_pages", "get_site_menu", "get_site_settings", "get_donations_status"];

/** Same tool, but with the themeId argument removed and forced to `id`, so a model cannot touch another theme. */
export function bindTheme(tool: Tool, id: string): Tool {
  if (!("themeId" in tool.schema.shape)) return tool;
  return { ...tool, schema: tool.schema.omit({ themeId: true } as any), run: (a, by) => tool.run({ ...a, themeId: id }, by) };
}

/** Form tools take a form id, not a theme id: the assistant may only touch forms that are in the theme it is editing. */
export function bindForm(tool: Tool, themeId: string, formInTheme: (themeId: string, formId: string) => boolean): Tool {
  if (!("formId" in tool.schema.shape)) return tool;
  return { ...tool, run: (a, by) => { if (!formInTheme(themeId, a.formId)) throw new Error("That form is not in this theme"); return tool.run(a, by); } };
}

/** Same idea for the site: the assistant can only look at the site its theme is linked to. */
export function bindSite(tool: Tool, id: string): Tool {
  if (!("siteId" in tool.schema.shape)) return tool;
  return { ...tool, schema: tool.schema.omit({ siteId: true } as any), run: (a, by) => tool.run({ ...a, siteId: id }, by) };
}

/** JSON Schema for an LLM / MCP client. */
export function inputSchema(tool: Tool): Record<string, unknown> {
  const j = zodToJsonSchema(tool.schema, { target: "jsonSchema7", $refStrategy: "none" }) as Record<string, any>;
  delete j.$schema; j.type = "object";
  return j;
}

/** Keep tool results small enough for a model's context. */
export function toText(result: unknown, max = 60_000): string {
  let s = JSON.stringify(result, null, 1);
  if (s.length > max) s = JSON.stringify(result); // compact before cutting: a cut-off JSON string is unusable
  return s.length > max ? s.slice(0, max) + `\n…[truncated ${s.length - max} characters]` : s;
}

/** What each tool needs from the caller. `arg` says which argument names the site or theme the tool acts on. */
export type ToolNeed = { perm: "authenticated" | "admin.settings" | "submissions.view" | "site.view" | "theme.edit" | "theme.deploy" | "site.manage" | "library.write"; arg?: "siteId" | "themeId" | "formId" };
export const TOOL_ACCESS: Record<string, ToolNeed> = {
  list_sites: { perm: "authenticated" }, list_themes: { perm: "authenticated" }, list_templates: { perm: "authenticated" }, list_section_types: { perm: "authenticated" },
  create_theme: { perm: "theme.edit", arg: "siteId" },
  get_theme_brief: { perm: "site.view", arg: "themeId" }, update_theme_brief: { perm: "theme.edit", arg: "themeId" }, check_theme_quality: { perm: "site.view", arg: "themeId" },
  apply_template: { perm: "site.view", arg: "themeId" }, save_as_template: { perm: "library.write" }, // the service checks edit rights on the target site
  get_theme: { perm: "site.view", arg: "themeId" }, validate_theme: { perm: "site.view", arg: "themeId" },
  edit_theme: { perm: "theme.edit", arg: "themeId" }, undo_theme: { perm: "theme.edit", arg: "themeId" },
  deploy_theme: { perm: "theme.deploy", arg: "themeId" },
  run_site_audit: { perm: "theme.edit", arg: "siteId" }, run_speed_test: { perm: "theme.edit", arg: "siteId" },
  list_missing_pages: { perm: "site.view", arg: "siteId" }, get_site_menu: { perm: "site.view", arg: "siteId" },
  list_site_themes: { perm: "site.manage", arg: "siteId" }, import_site_theme: { perm: "theme.edit", arg: "siteId" },
  get_blog_page_meta: { perm: "site.manage", arg: "siteId" }, set_blog_page_meta: { perm: "site.manage", arg: "siteId" },
  get_site_settings: { perm: "site.manage", arg: "siteId" }, update_site_settings: { perm: "site.manage", arg: "siteId" }, add_menu_link: { perm: "site.manage", arg: "siteId" }, create_post: { perm: "site.manage", arg: "siteId" },
  get_smtp_settings: { perm: "admin.settings" }, update_smtp_settings: { perm: "admin.settings" }, send_test_email: { perm: "admin.settings" },
  get_slack_settings: { perm: "site.manage", arg: "siteId" }, update_slack_settings: { perm: "site.manage", arg: "siteId" }, send_test_slack: { perm: "site.manage", arg: "siteId" },
  get_mattermost_settings: { perm: "site.manage", arg: "siteId" }, update_mattermost_settings: { perm: "site.manage", arg: "siteId" }, send_test_mattermost: { perm: "site.manage", arg: "siteId" },
  search_photos: { perm: "library.write" }, search_logos: { perm: "library.write" }, list_images: { perm: "library.write" }, import_image: { perm: "library.write" }, // the shared library: theme editors and above
  list_ghost_images: { perm: "theme.edit", arg: "siteId" },
  list_forms: { perm: "submissions.view", arg: "themeId" }, list_form_entries: { perm: "submissions.view", arg: "formId" },
  mark_entry_spam: { perm: "theme.edit", arg: "formId" }, mark_entry_not_spam: { perm: "theme.edit", arg: "formId" }, update_form_entry: { perm: "theme.edit", arg: "formId" }, add_form_entry_note: { perm: "theme.edit", arg: "formId" }, delete_form_entry: { perm: "theme.edit", arg: "formId" }, clear_form_spam: { perm: "theme.edit", arg: "formId" },
  get_integrations_status: { perm: "admin.settings" }, get_theme_screenshot: { perm: "site.view", arg: "themeId" },
  list_theme_versions: { perm: "site.view", arg: "themeId" }, restore_theme_version: { perm: "theme.edit", arg: "themeId" },
  list_my_sections: { perm: "authenticated" }, save_my_section: { perm: "library.write", arg: "themeId" }, add_my_section_to_theme: { perm: "theme.edit", arg: "themeId" },
  get_donations_status: { perm: "site.manage", arg: "siteId" },
  get_digest_settings: { perm: "authenticated" }, update_digest_settings: { perm: "authenticated" }, send_digest_now: { perm: "authenticated" },
};
