// Bulk changes to posts and pages on a live Ghost site: tags, access (visibility and tiers), published status and featured.
// Pure planning (what would change, as a patch) plus the apply and undo loops that talk to Ghost one item at a time.
import { ghost, type GhostConn } from "./ghost.js";

export type Kind = "posts" | "pages";
export interface TagChange { add?: string[]; remove?: string[]; set?: string[] }
/** Ghost stores a custom excerpt of at most 300 characters. */
export const EXCERPT_MAX = 300;
export interface BulkChanges { /** New excerpt text for each post or page id (an empty string clears it). */ excerpts?: Record<string, string>; tags?: TagChange; visibility?: { value: "public" | "members" | "paid" | "tiers"; tierIds?: string[] }; status?: "published" | "draft"; featured?: boolean }
export interface TagRef { id?: string; name: string; slug: string }
export interface Snapshot { excerpt: string; tags: TagRef[]; visibility: string; tiers: string[]; status: string; featured: boolean; published_at: string | null }
export interface FieldChange { field: "tags" | "access" | "status" | "featured" | "excerpt"; from: string; to: string }
export interface Plan { changes: FieldChange[]; patch: Record<string, unknown> }
export interface BulkItemResult { id: string; title: string; slug: string; before: Snapshot; after: Snapshot; fields: FieldChange["field"][] }

export const slugify = (s: string): string => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const snapshotOf = (e: any): Snapshot => ({
  excerpt: String(e?.custom_excerpt ?? ""),
  tags: (e?.tags ?? []).map((t: any) => ({ id: t.id ? String(t.id) : undefined, name: String(t.name ?? ""), slug: String(t.slug ?? slugify(String(t.name ?? ""))) })),
  visibility: String(e?.visibility ?? "public"), tiers: (e?.tiers ?? []).map((t: any) => String(t.id)), status: String(e?.status ?? "draft"), featured: !!e?.featured, published_at: e?.published_at ?? null,
});
const ACCESS: Record<string, string> = { public: "Public", members: "Members only", paid: "Paid members only", tiers: "Specific tiers" };
const accessText = (s: Pick<Snapshot, "visibility" | "tiers">, tierNames: Map<string, string>): string => s.visibility === "tiers" ? `Specific tiers (${s.tiers.map((id) => tierNames.get(id) ?? id).join(", ") || "none"})` : ACCESS[s.visibility] ?? s.visibility;
const tagsText = (t: TagRef[]): string => t.map((x) => x.name).join(", ") || "no tags";
export const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** Work out what a set of changes does to one post or page. `known` is the site's existing tags (to reuse their ids and spelling). */
export function plan(e: any, ch: BulkChanges, known: { id: string; name: string; slug: string }[], tierNames: Map<string, string> = new Map()): Plan {
  const before = snapshotOf(e); const changes: FieldChange[] = []; const patch: Record<string, unknown> = {};
  const find = (q: string) => { const k = q.trim().toLowerCase(); return known.find((t) => t.slug === k || t.slug === slugify(q) || t.name.toLowerCase() === k); };
  const ref = (q: string): TagRef => { const t = find(q); return t ? { id: t.id, name: t.name, slug: t.slug } : { name: q.trim(), slug: slugify(q) }; };
  if (ch.tags) {
    let next: TagRef[] = ch.tags.set ? ch.tags.set.filter((x) => x.trim()).map(ref) : [...before.tags];
    for (const a of ch.tags.add ?? []) if (a.trim()) { const r = ref(a); if (!next.some((t) => t.slug === r.slug)) next.push(r); }
    for (const rm of ch.tags.remove ?? []) { const r = ref(rm); next = next.filter((t) => t.slug !== r.slug); }
    const uniq: TagRef[] = []; for (const t of next) if (!uniq.some((u) => u.slug === t.slug)) uniq.push(t);
    if (!sameSet(uniq.map((t) => t.slug), before.tags.map((t) => t.slug)) || uniq.map((t) => t.slug).join() !== before.tags.map((t) => t.slug).join()) { changes.push({ field: "tags", from: tagsText(before.tags), to: tagsText(uniq) }); patch.tags = uniq.map((t) => (t.id ? { id: t.id } : { name: t.name })); }
  }
  if (ch.visibility) {
    const v = ch.visibility; const tiers = v.value === "tiers" ? [...new Set(v.tierIds ?? [])] : [];
    if (v.value === "tiers" && !tiers.length) throw new Error("Choose at least one tier for specific-tier access");
    if (v.value !== before.visibility || (v.value === "tiers" && !sameSet(tiers, before.tiers))) { changes.push({ field: "access", from: accessText(before, tierNames), to: accessText({ visibility: v.value, tiers }, tierNames) }); patch.visibility = v.value; if (v.value === "tiers") patch.tiers = tiers.map((id) => ({ id })); }
  }
  if (ch.status && ch.status !== before.status) {
    changes.push({ field: "status", from: before.status === "scheduled" ? "Scheduled" : before.status === "published" ? "Published" : before.status === "draft" ? "Draft" : before.status, to: ch.status === "published" ? "Published" : "Draft" });
    patch.status = ch.status; if (ch.status === "published" && before.status === "scheduled") patch.published_at = new Date().toISOString();
  }
  const ex = ch.excerpts && e?.id !== undefined ? ch.excerpts[String(e.id)] : undefined;
  if (ex !== undefined) {
    const t = ex.trim(); if (t.length > EXCERPT_MAX) throw new Error(`The excerpt for “${e.title ?? e.id}” is ${t.length} characters; Ghost allows ${EXCERPT_MAX}`);
    if (t !== before.excerpt.trim()) { changes.push({ field: "excerpt", from: before.excerpt.trim() || "(none)", to: t || "(cleared)" }); patch.custom_excerpt = t === "" ? null : t; }
  }
  if (ch.featured !== undefined && ch.featured !== before.featured) { changes.push({ field: "featured", from: before.featured ? "Featured" : "Not featured", to: ch.featured ? "Featured" : "Not featured" }); patch.featured = ch.featured; }
  return { changes, patch };
}

export const describeChanges = (ch: BulkChanges, tierNames: Map<string, string>): string => {
  const p: string[] = [];
  if (ch.tags?.set) p.push(`set tags to ${ch.tags.set.join(", ") || "none"}`); if (ch.tags?.add?.length) p.push(`add tags ${ch.tags.add.join(", ")}`); if (ch.tags?.remove?.length) p.push(`remove tags ${ch.tags.remove.join(", ")}`);
  if (ch.visibility) p.push(`access ${accessText({ visibility: ch.visibility.value, tiers: ch.visibility.tierIds ?? [] }, tierNames).toLowerCase()}`); if (ch.status) p.push(`status ${ch.status}`); if (ch.featured !== undefined) p.push(ch.featured ? "featured" : "not featured"); if (ch.excerpts) p.push(`${Object.keys(ch.excerpts).length} excerpt${Object.keys(ch.excerpts).length === 1 ? "" : "s"}`);
  return p.join("; ");
};

export interface ApplyReport { changed: BulkItemResult[]; unchanged: number; missing: string[]; failed: { id: string; title: string; error: string }[] }
/** Apply the changes to each id, one at a time, against what is on the site at that moment. Stops nothing on an error: it is listed. */
export async function applyBulk(c: GhostConn, kind: Kind, ids: string[], ch: BulkChanges): Promise<ApplyReport> {
  const known = await ghost.tagList(c); const tierNames = new Map((await ghost.tierList(c)).map((t) => [t.id, t.name]));
  const rep: ApplyReport = { changed: [], unchanged: 0, missing: [], failed: [] };
  for (const id of ids) {
    let cur: any; try { cur = await ghost.getContent(c, kind, id); } catch (e) { rep.failed.push({ id, title: id, error: (e as Error).message }); continue; }
    if (!cur) { rep.missing.push(id); continue; }
    try {
      const p = plan(cur, ch, known, tierNames); if (!p.changes.length) { rep.unchanged++; continue; }
      const r = await ghost.replaceEntity(c, kind, id, { ...p.patch, updated_at: cur.updated_at }); const after = snapshotOf(r?.[kind]?.[0] ?? { ...cur, ...p.patch });
      rep.changed.push({ id, title: String(cur.title ?? ""), slug: String(cur.slug ?? ""), before: snapshotOf(cur), after, fields: p.changes.map((x) => x.field) });
    } catch (e) { rep.failed.push({ id, title: String(cur.title ?? id), error: (e as Error).message }); }
  }
  return rep;
}

export interface UndoReport { restored: number; skipped: { id: string; title: string; reason: string }[]; failed: { id: string; title: string; error: string }[] }
/** Put back what a bulk change altered, field by field, leaving alone anything someone has changed since. */
export async function undoBulk(c: GhostConn, kind: Kind, items: BulkItemResult[]): Promise<UndoReport> {
  const rep: UndoReport = { restored: 0, skipped: [], failed: [] };
  for (const it of items) {
    let cur: any; try { cur = await ghost.getContent(c, kind, it.id); } catch (e) { rep.failed.push({ id: it.id, title: it.title, error: (e as Error).message }); continue; }
    if (!cur) { rep.skipped.push({ id: it.id, title: it.title, reason: "no longer exists" }); continue; }
    const now = snapshotOf(cur); const patch: Record<string, unknown> = {}; const kept: string[] = [];
    for (const f of it.fields) {
      if (f === "tags") { if (now.tags.map((t) => t.slug).join() !== it.after.tags.map((t) => t.slug).join()) { kept.push("tags"); continue; } patch.tags = it.before.tags.map((t) => (t.id ? { id: t.id } : { name: t.name })); }
      if (f === "access") { if (now.visibility !== it.after.visibility || !sameSet(now.tiers, it.after.tiers)) { kept.push("access"); continue; } patch.visibility = it.before.visibility; if (it.before.visibility === "tiers") patch.tiers = it.before.tiers.map((id) => ({ id })); }
      if (f === "status") { if (now.status !== it.after.status) { kept.push("status"); continue; } patch.status = it.before.status === "scheduled" ? "scheduled" : it.before.status; if (it.before.status !== "draft" && it.before.published_at) patch.published_at = it.before.published_at; }
      if (f === "featured") { if (now.featured !== it.after.featured) { kept.push("featured"); continue; } patch.featured = it.before.featured; }
      if (f === "excerpt") { if (now.excerpt.trim() !== it.after.excerpt.trim()) { kept.push("excerpt"); continue; } patch.custom_excerpt = it.before.excerpt.trim() === "" ? null : it.before.excerpt; }
    }
    if (!Object.keys(patch).length) { rep.skipped.push({ id: it.id, title: it.title, reason: kept.length ? `${kept.join(", ")} changed since` : "nothing to restore" }); continue; }
    try { await ghost.replaceEntity(c, kind, it.id, { ...patch, updated_at: cur.updated_at }); rep.restored++; if (kept.length) rep.skipped.push({ id: it.id, title: it.title, reason: `${kept.join(", ")} changed since, left as it is` }); } catch (e) { rep.failed.push({ id: it.id, title: it.title, error: (e as Error).message }); }
  }
  return rep;
}
