/** What `GET /api/overview` returns per site, and the rules that turn it into the dashboard's "Needs attention" list. */
export type SiteOverview = {
  siteId: string;
  /** when the theme now live on this site was deployed */
  deployedAt: number | null;
  connection: { ok: boolean; text: string; at: number } | null;
  audit: { id: string; at: number; fix: number; improve: number } | null;
  speed: { at: number; score: number | null } | null;
  unpublished: { themeId: string; name: string; at: number } | null;
};
export type DeployRow = { themeId: string; themeName: string; siteId: string; siteName: string; status: string; at: number };
export type Overview = { sites: SiteOverview[]; deploys: DeployRow[] };
export type Attention = { id: string; level: "bad" | "warn"; title: string; siteId: string; siteName: string; action: string; kind: "connection" | "deploy" | "audit"; themeId?: string };
/** A connection result seen in this browser session (from "Test connection"), newer than the saved one. */
export type LocalConn = { ok: boolean; text: string; at: number } | "busy";

export const shortDate = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The connection to show for a site: this session's test if there is one, else the last saved result, else null (never tested). */
export const connectionOf = (o: SiteOverview | undefined, local: LocalConn | undefined) => (local && local !== "busy" ? local : o?.connection ?? null);

/** Things worth a look, worst first. Only sites the caller may act on are listed. */
export function attention(sites: { id: string; name: string }[], ov: Overview | null, canAct: (siteId: string) => boolean, local: Record<string, LocalConn> = {}): Attention[] {
  const out: Attention[] = [];
  for (const s of sites) {
    if (!canAct(s.id)) continue;
    const o = ov?.sites.find((x) => x.siteId === s.id); const conn = connectionOf(o, local[s.id]);
    if (conn && !conn.ok) out.push({ id: `${s.id}:conn`, level: "bad", kind: "connection", title: `Connection failed: ${conn.text}`, siteId: s.id, siteName: s.name, action: "Edit connection" });
    if (o?.unpublished) out.push({ id: `${s.id}:deploy`, level: "warn", kind: "deploy", title: `${o.unpublished.name} has edits that are not deployed`, siteId: s.id, siteName: s.name, action: "Review and deploy", themeId: o.unpublished.themeId });
    if (o?.audit && o.audit.fix > 0) out.push({ id: `${s.id}:audit`, level: "warn", kind: "audit", title: `${o.audit.fix} ${o.audit.fix === 1 ? "problem" : "problems"} to fix from the ${shortDate(o.audit.at)} SEO audit`, siteId: s.id, siteName: s.name, action: "Open the audit" });
  }
  return out.sort((a, b) => Number(a.level === "warn") - Number(b.level === "warn"));
}
