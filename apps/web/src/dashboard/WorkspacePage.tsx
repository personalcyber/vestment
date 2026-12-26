import type { Me } from "../api.ts";
import { Banner, Tabs } from "../ui/index.ts";
import { InboxPage } from "./InboxPage.tsx";
import type { Inbox } from "./inbox.ts";
import { Admin } from "../Admin.tsx";
import { AiPage } from "./AiPage.tsx";
import { IntegrationsPage } from "./IntegrationsPage.tsx";
import { NotificationsPage } from "./NotificationsPage.tsx";

/** Workspace settings are pages, not dialogs: they hold several sections and would scroll inside a popup. They live under the dashboard's sidebar and are addressed as `#/workspace/<id>`. */
export type WorkspaceId = "ai" | "inbox" | "notifications" | "integrations" | "admin";
const IDS: WorkspaceId[] = ["ai", "inbox", "notifications", "integrations", "admin"];

export const readWorkspace = (): WorkspaceId | null => { const m = /^#\/workspace\/([\w-]+)(?:\?form=f_[a-f0-9]{20})?$/.exec(location.hash)?.[1]; return IDS.find((x) => x === m) ?? null; };
/** The form the inbox should open, from `#/workspace/inbox?form=<id>`. */
export const readInboxForm = (): string | null => /^#\/workspace\/inbox\?form=(f_[a-f0-9]{20})$/.exec(location.hash)?.[1] ?? null;
export const goWorkspace = (id: WorkspaceId, form?: string) => { location.hash = `/workspace/${id}${id === "inbox" && form ? `?form=${form}` : ""}`; };

export function WorkspacePage({ id, me, manageSites, inbox, onInboxChanged }: { id: WorkspaceId; me: Me; manageSites: { id: string; name: string }[]; inbox: Inbox | null; onInboxChanged: () => Promise<void> | void }) {
  const canSettings = me.perms.includes("admin.settings");
  if (id === "ai") return <AiPage canConfigure={canSettings} />;
  if (id === "inbox" || id === "notifications") return <div className="stack">
    <h2 className="ui-sr">Notifications</h2>
    <Tabs variant="segmented" label="Notifications" value={id} onChange={(v) => goWorkspace(v as WorkspaceId)} items={[{ id: "inbox", label: inbox?.newTotal ? `Form entries (${inbox.newTotal} new)` : "Form entries" }, { id: "notifications", label: "Digest settings" }]} />
    {id === "inbox" ? <InboxPage inbox={inbox} formId={readInboxForm()} onSelect={(f) => goWorkspace("inbox", f)} onChanged={onInboxChanged} /> : <NotificationsPage admin={canSettings} manageSites={manageSites} />}</div>;
  if (id === "integrations" && canSettings) return <IntegrationsPage />;
  if (id === "admin" && me.perms.includes("admin.users")) return <Admin me={me} />;
  return <Banner tone="warn" role="status">This page is not available to your account.</Banner>;
}
