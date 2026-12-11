import type { Me } from "../api.ts";
import { Banner } from "../ui/index.ts";
import { Admin } from "../Admin.tsx";
import { AiPage } from "./AiPage.tsx";
import { IntegrationsPage } from "./IntegrationsPage.tsx";
import { NotificationsPage } from "./NotificationsPage.tsx";

/** Workspace settings are pages, not dialogs: they hold several sections and would scroll inside a popup. They live under the dashboard's sidebar and are addressed as `#/workspace/<id>`. */
export type WorkspaceId = "ai" | "notifications" | "integrations" | "admin";
const IDS: WorkspaceId[] = ["ai", "notifications", "integrations", "admin"];

export const readWorkspace = (): WorkspaceId | null => { const m = /^#\/workspace\/([\w-]+)$/.exec(location.hash)?.[1]; return IDS.find((x) => x === m) ?? null; };
export const goWorkspace = (id: WorkspaceId) => { location.hash = `/workspace/${id}`; };

export function WorkspacePage({ id, me, manageSites }: { id: WorkspaceId; me: Me; manageSites: { id: string; name: string }[] }) {
  const canSettings = me.perms.includes("admin.settings");
  if (id === "ai") return <AiPage canConfigure={canSettings} />;
  if (id === "notifications") return <NotificationsPage admin={canSettings} manageSites={manageSites} />;
  if (id === "integrations" && canSettings) return <IntegrationsPage />;
  if (id === "admin" && me.perms.includes("admin.users")) return <Admin me={me} />;
  return <Banner tone="warn" role="status">This page is not available to your account.</Banner>;
}
