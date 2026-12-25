import { LIMITS, type AuditPage, type Issue, type Report } from "./audit.ts";

/** Where a fix is made. An agent needs this more than the issue code: it decides which tool or file to touch. */
export type FixTarget = "ghost_entry" | "ghost_settings" | "theme" | "hosting";
export interface ReportItem {
  id: string; severity: Issue["severity"]; code: string; url: string; pageType: string; slug?: string; target: FixTarget;
  problem: string; instruction: string; verify: string; limits?: { min?: number; max?: number };
  current?: Record<string, string>; images?: string[]; details?: string[];
}
export interface FixReport { schemaVersion: 1; kind: "seo-fix-report"; site: string; audited: string; summary: { open: number; fix: number; improve: number }; notes: string[]; rules: string[]; items: ReportItem[] }

export const RULES = [
  "Change only the fields named in each item. Do not rewrite body copy, rename URLs or delete content.",
  "Do not invent facts. Write titles, descriptions and alt text only from the page content shown (title, heading, excerpt).",
  `Titles: ${LIMITS.titleMin}-${LIMITS.titleMax} characters. Meta descriptions: ${LIMITS.descMin}-${LIMITS.descMax} characters. Each page needs its own.`,
  "Alt text describes what the picture shows in under 125 characters, with no 'image of'. Use an empty alt only for purely decorative pictures.",
  "Each page has exactly one H1, and headings inside a post never skip a level.",
  "Items with target 'theme' are edited in the Vestment theme, not in Ghost.",
];

const GHOST_ENTRY = new Set(["title_missing", "title_long", "title_short", "meta_description_missing", "meta_description_long", "meta_description_short", "duplicate_title", "duplicate_description", "post_img_alt_missing", "post_heading_levels"]);
const HOSTING = new Set(["robots_missing", "robots_no_sitemap", "www_variant", "http_no_redirect", "sitemap_missing", "sitemap_invalid"]);

const INSTRUCTION: Record<string, string> = {
  title_missing: "Write a title for this page.", title_long: `Shorten the title to ${LIMITS.titleMax} characters or fewer, keeping the key words first.`, title_short: `Write a fuller title of at least ${LIMITS.titleMin} characters.`,
  meta_description_missing: "Write a meta description for this page.", meta_description_long: `Shorten the meta description to ${LIMITS.descMax} characters or fewer.`, meta_description_short: `Expand the meta description to ${LIMITS.descMin}-${LIMITS.descMax} characters.`,
  duplicate_title: "Give this page a title that differs from the other pages listed.", duplicate_description: "Give this page a meta description that differs from the other pages listed.",
  site_description_short: `Set the site description (Ghost settings) to ${LIMITS.descMin}-${LIMITS.descMax} characters describing the whole site.`,
  og_image_missing: "Set a sharing (social) image for this page.",
  post_img_alt_missing: "Add alt text to each picture listed in 'images' inside the post's content.", post_heading_levels: "Fix heading levels inside the post's content: one H1 at most (the title), and no skipped levels.",
  img_alt_missing: "Add alt text to the theme's images that lack it (find them in the page markup).", h1_missing: "Give the page one main heading (H1).", h1_multiple: "Keep a single H1 and demote the others.",
  placeholder_link: "Point each listed link at a real address, or remove it.", page_noindex: "Remove 'noindex' if the page should appear in search; otherwise remove it from the sitemap.",
  broken_link: "Fix or redirect the broken address (301 to the closest live page), then update links that point to it.", page_error: "Make this sitemap page load, or remove it from the sitemap.",
  robots_missing: "Serve a robots.txt that links to the sitemap.", robots_no_sitemap: "Add a 'Sitemap:' line to robots.txt.", www_variant: "Redirect the www/non-www variant to the main host.", http_no_redirect: "Redirect http:// to https://.",
  manifest_missing: "Turn on the web app manifest in the theme's Design settings and redeploy with routes applied.", manifest_broken: "Make the linked web app manifest load as valid JSON with a name.",
};
const VERIFY: Record<string, string> = {
  title_missing: "The page <title> is non-empty.", title_long: `The <title> is ${LIMITS.titleMax} characters or fewer.`, title_short: `The <title> is ${LIMITS.titleMin}+ characters.`,
  meta_description_missing: "The meta description is present.", meta_description_long: `The meta description is ${LIMITS.descMax} characters or fewer.`, meta_description_short: `The meta description is ${LIMITS.descMin}-${LIMITS.descMax} characters.`,
  post_img_alt_missing: "Every <img> in the post body has non-empty alt text.", post_heading_levels: "Headings in the post body descend one level at a time with no extra H1.",
};

const target = (i: Issue): FixTarget => {
  if (i.code === "site_description_short") return "ghost_settings";
  if (i.code === "og_image_missing") return i.type === "home" ? "ghost_settings" : "ghost_entry";
  if (GHOST_ENTRY.has(i.code)) return i.type === "post" || i.type === "page" ? "ghost_entry" : "theme";
  if (HOSTING.has(i.code)) return "hosting";
  return "theme";
};

const trim = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Build the report from a saved audit. Pure: no network, no model, nothing secret (only what the public pages already show). */
export interface VisitorMissing { path: string; count: number; last: number; referrer?: string; kind?: string; page?: string }

export function buildFixReport(r: Report, includeResolved = false, visitorMissing: VisitorMissing[] = []): FixReport {
  const byUrl = new Map<string, AuditPage>(r.pages.map((p) => [p.url, p]));
  const open = r.issues.filter((i) => includeResolved || !i.resolved);
  const items: ReportItem[] = open.map((i) => {
    const p = byUrl.get(i.url); const t = target(i);
    const current: Record<string, string> = {};
    if (p) { if (p.title) current.title = p.title; if (p.h1) current.h1 = p.h1; if (p.description) current.description = p.description; if (p.excerpt) current.excerpt = trim(p.excerpt, 400); }
    const textual = i.fixable === "title" || i.fixable === "meta_description";
    const limits = i.code.startsWith("title") || i.code === "duplicate_title" ? { min: LIMITS.titleMin, max: LIMITS.titleMax } : i.code.includes("description") ? { min: LIMITS.descMin, max: LIMITS.descMax } : undefined;
    return {
      id: i.id, severity: i.severity, code: i.code, url: i.url, pageType: i.type, ...(i.slug ? { slug: i.slug } : {}), target: t,
      problem: i.message, instruction: INSTRUCTION[i.code] ?? "Resolve the problem described.", verify: VERIFY[i.code] ?? "Run the SEO audit again; this finding no longer appears.",
      ...(limits ? { limits } : {}), ...(Object.keys(current).length ? { current } : {}),
      ...(i.items?.length && i.fixable === "post_alt" ? { images: i.items } : i.items?.length ? { details: i.code === "broken_link" ? i.items.map((u) => `linked from ${u}`) : i.items } : {}),
      ...(i.detail && !textual && !i.items?.length ? { details: [i.detail] } : {}),
    };
  });
  // Addresses real visitors asked for and did not find (reported by the theme's 404 page). Each is a missing page or file somebody still links to.
  for (const m of visitorMissing) {
    const asset = m.kind === "asset"; const details = [`requested ${m.count} time${m.count === 1 ? "" : "s"}, last ${new Date(m.last).toISOString().slice(0, 10)}`];
    if (m.referrer) details.push(`visitors came from ${m.referrer}`); if (asset && m.page) details.push(`used by the page ${m.page}`);
    items.push({ id: "visitor_404:" + m.path, severity: "improve", code: asset ? "visitor_missing_file" : "visitor_missing_page", url: r.siteUrl + m.path, pageType: asset ? "file" : "page", target: asset ? "theme" : "ghost_settings",
      problem: asset ? "A picture or file that a page asks for does not exist." : "Visitors asked for this address and got a 404.",
      instruction: asset ? `Restore the file at ${m.path}, or change the page that uses it${m.page ? ` (${m.page})` : ""} to point at one that exists.` : `Add a 301 redirect from ${m.path} to the closest live page (theme redirects or Ghost's redirects.yaml), or republish the page at that address.`,
      verify: `Requesting ${m.path} no longer returns 404.`, details });
  }
  return {
    schemaVersion: 1, kind: "seo-fix-report", site: r.siteUrl, audited: new Date(r.finished).toISOString(),
    summary: { open: items.length, fix: items.filter((x) => x.severity === "fix").length, improve: items.filter((x) => x.severity === "improve").length },
    notes: r.notes, rules: RULES, items,
  };
}

const GROUP_TITLE: Record<FixTarget, string> = { ghost_entry: "Fix in Ghost (posts and pages)", ghost_settings: "Fix in Ghost settings", theme: "Fix in the Vestment theme", hosting: "Fix in hosting / DNS / site files" };

export function fixReportMarkdown(f: FixReport): string {
  const L: string[] = [];
  L.push(`# SEO fix report for ${f.site}`, "", `Audited ${f.audited}. ${f.summary.open} open items (${f.summary.fix} must-fix, ${f.summary.improve} improvements).`, "",
    "## Your task", "", "Work through the items below and fix each one. Items are grouped by where the fix is made. After each fix, check the 'Done when' line.", "", "## Rules", "", ...f.rules.map((x) => `- ${x}`), "");
  if (f.notes.length) L.push("## Audit notes", "", ...f.notes.map((x) => `- ${x}`), "");
  for (const g of ["ghost_entry", "ghost_settings", "theme", "hosting"] as FixTarget[]) {
    const items = f.items.filter((x) => x.target === g); if (!items.length) continue;
    L.push(`## ${GROUP_TITLE[g]} (${items.length})`, "");
    for (const x of items) {
      L.push(`### ${x.code}: ${x.url}`, "", `- Severity: ${x.severity}${x.slug ? ` · ${x.pageType} slug \`${x.slug}\`` : ` · ${x.pageType}`} · id \`${x.id}\``, `- Problem: ${x.problem}`, `- Do: ${x.instruction}`);
      if (x.limits) L.push(`- Length: ${x.limits.min ?? 0}-${x.limits.max} characters`);
      for (const [k, v] of Object.entries(x.current ?? {})) L.push(`- Current ${k}: ${v}`);
      if (x.images?.length) L.push("- Images without alt text:", ...x.images.map((s) => `  - ${s}`));
      if (x.details?.length) L.push("- Details:", ...x.details.map((s) => `  - ${s}`));
      L.push(`- Done when: ${x.verify}`, "");
    }
  }
  return L.join("\n");
}
