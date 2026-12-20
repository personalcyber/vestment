import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Command } from "@ghost-editor/core";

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
  applyCommands(id: string, commands: unknown[], by: string): unknown;
  undo(id: string): unknown;
  validate(id: string): Promise<unknown>;
  deploy(id: string, o: { siteId?: string; activate: boolean; confirmReplace: boolean; createPages?: boolean }, by: string): Promise<unknown>;
  runAudit(siteId: string, by: string): Promise<unknown>;
  runSpeedTest(siteId: string, strategy: "mobile" | "desktop"): Promise<unknown>;
  listMissingPages(siteId: string): unknown;
  getSiteMenu(siteId: string): Promise<unknown>;
  listSiteThemes(siteId: string): Promise<unknown>;
  importSiteTheme(siteId: string, name: string, by: string): Promise<unknown>;
  getSiteSettings(siteId: string): Promise<unknown>;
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
}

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
    t({ name: "list_sites", description: "List the connected Ghost sites (no credentials are ever returned).", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listSites() }),
    t({ name: "list_themes", description: "List the themes being edited, with the site each is linked to and where it is live.", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listThemes() }),
    t({ name: "list_templates", description: "List starter templates usable with create_theme (id, name, description).", schema: z.object({}), readOnly: true, destructive: false, run: () => svc.listTemplates() }),
    t({ name: "list_section_types", description: "Without arguments: list every section type (type, label, category, pages, and the names of its own settings). With `type`: the full definition of that one section — every setting with its kind, allowed options and list-item fields, including the layout settings shared by all page sections. Call it with `type` before adding or editing a section.", schema: z.object({ type: z.string().max(40).optional().describe("A section type, e.g. \"hero\"") }), readOnly: true, destructive: false, run: (a) => svc.listSectionTypes(a.type) }),
    t({
      name: "create_theme", description: "Create a new theme from a starter (use \"blank\" to start from scratch). Without siteId it is a template; with siteId it is that site's own theme.",
      schema: z.object({ name: z.string().min(1).max(80), template: z.string().default("starter"), siteId: siteId.optional() }), readOnly: false, destructive: false,
      run: (a, by) => { const r = svc.createTheme(a.name, a.siteId, a.template, by); return { id: r.id, theme: r.theme }; },
    }),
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
      description: "Apply one or more edit commands to a theme atomically (all or none; one undo step). Commands: addSection, removeSection, moveSection, duplicateSection, updateSection (merges settings), updateDesign (merges design tokens), setString, rename, setMenu, clearMenu, setRedirects, setArchive, and custom page templates: addTemplate (name) creates a page called custom-<slug> that the section commands accept as `page`; renameTemplate, removeTemplate, setTemplateBrand (own accent colour). Section settings are validated; an invalid command rejects the whole batch with the reason.",
      schema: z.object({ themeId, commands: z.array(Command).min(1).max(50) }), readOnly: false, destructive: false,
      run: (a, by) => svc.applyCommands(a.themeId, a.commands, by),
    }),
    t({ name: "undo_theme", description: "Undo the last edit to a theme.", schema: z.object({ themeId }), readOnly: false, destructive: false, run: (a) => svc.undo(a.themeId) }),
    t({ name: "validate_theme", description: "Run Ghost's own theme validator on the theme and report errors and warnings.", schema: z.object({ themeId }), readOnly: true, destructive: false, run: (a) => svc.validate(a.themeId) }),
    t({
      name: "deploy_theme",
      description: "Deploy a theme to its Ghost site. If a different theme is live this fails with the live theme's name unless confirmReplace is true — only set that when the user has explicitly agreed to replace the live theme.",
      schema: z.object({ themeId, siteId: siteId.optional(), activate: z.boolean().default(true), confirmReplace: z.boolean().default(false), createPages: z.boolean().default(false).describe("Also create a published Ghost page for each custom template") }), readOnly: false, destructive: true,
      run: (a, by) => svc.deploy(a.themeId, { siteId: a.siteId, activate: a.activate, confirmReplace: a.confirmReplace, createPages: a.createPages }, by),
    }),
    t({
      name: "run_site_audit",
      description: "Crawl a connected Ghost site's public pages and report SEO problems (titles, descriptions, headings, alt text, broken links, sitemap, robots.txt). Issues are marked 'fix' or 'improve'. Read-only: it changes nothing on the site.",
      schema: z.object({ siteId }), readOnly: true, destructive: false, run: (a, by) => svc.runAudit(a.siteId, by),
    }),
    t({
      name: "run_speed_test",
      description: "Measure a connected Ghost site's speed with Google PageSpeed Insights (Core Web Vitals: LCP, CLS, TBT, FCP, plus real-visitor data when Google has it) and get the few fixes worth doing, in plain words. Takes up to a minute. Read-only.",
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
export const ASSISTANT_TOOLS = ["get_theme", "list_section_types", "edit_theme", "undo_theme", "validate_theme"];
/** Read-only extras offered only when the theme is linked to a site. */
export const ASSISTANT_SITE_TOOLS = ["run_site_audit", "run_speed_test", "list_missing_pages", "get_site_menu", "get_site_settings"];

/** Same tool, but with the themeId argument removed and forced to `id`, so a model cannot touch another theme. */
export function bindTheme(tool: Tool, id: string): Tool {
  if (!("themeId" in tool.schema.shape)) return tool;
  return { ...tool, schema: tool.schema.omit({ themeId: true } as any), run: (a, by) => tool.run({ ...a, themeId: id }, by) };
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
export type ToolNeed = { perm: "authenticated" | "admin.settings" | "site.view" | "theme.edit" | "theme.deploy" | "site.manage" | "library.write"; arg?: "siteId" | "themeId" };
export const TOOL_ACCESS: Record<string, ToolNeed> = {
  list_sites: { perm: "authenticated" }, list_themes: { perm: "authenticated" }, list_templates: { perm: "authenticated" }, list_section_types: { perm: "authenticated" },
  create_theme: { perm: "theme.edit", arg: "siteId" },
  apply_template: { perm: "site.view", arg: "themeId" }, save_as_template: { perm: "library.write" }, // the service checks edit rights on the target site
  get_theme: { perm: "site.view", arg: "themeId" }, validate_theme: { perm: "site.view", arg: "themeId" },
  edit_theme: { perm: "theme.edit", arg: "themeId" }, undo_theme: { perm: "theme.edit", arg: "themeId" },
  deploy_theme: { perm: "theme.deploy", arg: "themeId" },
  run_site_audit: { perm: "theme.edit", arg: "siteId" }, run_speed_test: { perm: "theme.edit", arg: "siteId" },
  list_missing_pages: { perm: "site.view", arg: "siteId" }, get_site_menu: { perm: "site.view", arg: "siteId" },
  list_site_themes: { perm: "site.manage", arg: "siteId" }, import_site_theme: { perm: "theme.edit", arg: "siteId" },
  get_site_settings: { perm: "site.manage", arg: "siteId" }, update_site_settings: { perm: "site.manage", arg: "siteId" }, add_menu_link: { perm: "site.manage", arg: "siteId" }, create_post: { perm: "site.manage", arg: "siteId" },
  get_smtp_settings: { perm: "admin.settings" }, update_smtp_settings: { perm: "admin.settings" }, send_test_email: { perm: "admin.settings" },
  get_slack_settings: { perm: "site.manage", arg: "siteId" }, update_slack_settings: { perm: "site.manage", arg: "siteId" }, send_test_slack: { perm: "site.manage", arg: "siteId" },
  get_mattermost_settings: { perm: "site.manage", arg: "siteId" }, update_mattermost_settings: { perm: "site.manage", arg: "siteId" }, send_test_mattermost: { perm: "site.manage", arg: "siteId" },
  search_photos: { perm: "library.write" }, search_logos: { perm: "library.write" }, list_images: { perm: "library.write" }, import_image: { perm: "library.write" }, // the shared library: theme editors and above
  list_ghost_images: { perm: "theme.edit", arg: "siteId" },
  get_digest_settings: { perm: "authenticated" }, update_digest_settings: { perm: "authenticated" }, send_digest_now: { perm: "authenticated" },
};
