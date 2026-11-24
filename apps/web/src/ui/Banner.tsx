import type { ReactNode } from "react";

/** Inline message tied to a screen or form; it stays until the thing is fixed or dismissed (docs/DESIGN-STANDARD.md, Feedback).
 *  `role` is required so every use decides: "alert" for something the person must see now, "status" for information. */
export function Banner({ tone = "info", role, action, className = "", children, ...rest }: { tone?: "info" | "ok" | "warn" | "danger"; role: "alert" | "status" | "alertdialog"; action?: ReactNode; className?: string; children: ReactNode } & { "data-testid"?: string }) {
  return <div {...rest} role={role} className={`ui-banner ui-banner--${tone} ${className}`.trim()}>
    {action ? <><div className="ui-banner__body">{children}</div><div className="ui-banner__action">{action}</div></> : children}
  </div>;
}
