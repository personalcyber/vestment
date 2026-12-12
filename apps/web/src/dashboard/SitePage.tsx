import type { Me, Site } from "../api.ts";
import type { Theme, Focus } from "../App.tsx";
import { Banner, Button, Loading } from "../ui/index.ts";
import { ContentEditor } from "../Content.tsx";
import { AuditPage } from "./AuditPage.tsx";
import { PostCreatorPage } from "./PostCreatorPage.tsx";
import { SpeedPage } from "./SpeedPage.tsx";

/** A site's tools are pages, addressed as `#/site/<id>/<tool>`. */
export type SiteTool = "new-post" | "audit" | "speed" | "content";
export type SitePageRoute = { id: string; tool: SiteTool };
const TOOLS: SiteTool[] = ["new-post", "audit", "speed", "content"];

export const readSitePage = (): SitePageRoute | null => { const m = /^#\/site\/([\w-]+)\/([\w-]+)$/.exec(location.hash); const tool = TOOLS.find((t) => t === m?.[2]); return m && tool ? { id: m[1], tool } : null; };
export const goSite = (id: string, tool: SiteTool) => { location.hash = `/site/${id}/${tool}`; };

export function SitePage({ route, site, loaded, role, themes, onOpen, onBack }: { route: SitePageRoute; site: Site | undefined; loaded: boolean; role: string; themes: Theme[]; onOpen: (id: string, focus?: Focus) => void; onBack: () => void }) {
  const back = <Button onClick={onBack}>Back to sites</Button>;
  if (!site) return loaded ? <Banner tone="warn" role="status">This site is not available to your account. {back}</Banner> : <Loading />;
  const manager = role === "manager";
  if (route.tool === "new-post") return manager ? <PostCreatorPage site={site} onClose={onBack} /> : <Banner tone="warn" role="status">Only a manager of {site.name} can write a post for it. {back}</Banner>;
  if (route.tool === "content") return manager ? <ContentEditor site={site} onClose={onBack} /> : <Banner tone="warn" role="status">Only a manager of {site.name} can edit its content in bulk. {back}</Banner>;
  if (role === "viewer") return <Banner tone="warn" role="status">Viewers of {site.name} cannot run this check. {back}</Banner>;
  return route.tool === "audit" ? <AuditPage site={site} themes={themes} onOpen={onOpen} onClose={onBack} /> : <SpeedPage site={site} onClose={onBack} />;
}
