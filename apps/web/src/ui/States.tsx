import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";

/** Nothing to show yet. Wording: "No themes yet." when there are none, "No themes match." when a filter hides them all. */
export function EmptyState({ as: Tag = "p", small = false, children }: { as?: "p" | "li" | "div"; small?: boolean; children: ReactNode }) {
  return <Tag className={`ui-empty muted${small ? " small" : ""}`}>{children}</Tag>;
}

/** Something is loading. Wording: "Loading…" or "Loading <the thing>…". Announced politely to screen readers. */
export function Loading({ as: Tag = "p", children = "Loading…" }: { as?: "p" | "div" | "span"; children?: ReactNode }) {
  return <Tag className="ui-loading muted" role="status"><Icon name="loader-circle" size={14} className="ui-spin" /> {children}</Tag>;
}

/** Empty or loading row spanning a whole table. Use inside <tbody>. */
export function EmptyRow({ colSpan, loading = false, children }: { colSpan: number; loading?: boolean; children?: ReactNode }) {
  return <tr><td colSpan={colSpan}>{loading ? <Loading as="div">{children}</Loading> : <EmptyState as="div">{children}</EmptyState>}</td></tr>;
}
