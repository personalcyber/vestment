import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon, type IconName } from "./Icon.tsx";

type Common = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "style" | "children"> & {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "link";
  size?: "sm" | "md";
  /** Shows a spinner, disables the button and keeps its size. */
  busy?: boolean;
  /** Why the button is disabled, when that is not obvious. Shown as a tooltip and read by screen readers. */
  disabledReason?: string;
};
type WithText = Common & { children: ReactNode; icon?: IconName; iconEnd?: IconName; iconOnly?: never };
/** An icon-only button must say what it does: `aria-label` is required by the type. */
type IconOnly = Common & { iconOnly: IconName; "aria-label": string; children?: never; icon?: never; iconEnd?: never };

/** The one editor button (docs/DESIGN-STANDARD.md). Defaults to type="button" so it never submits a form by accident. */
export function Button(props: WithText | IconOnly) {
  const { variant = "secondary", size = "md", busy = false, disabledReason, iconOnly, icon, iconEnd, children, type = "button", disabled, onClick, ...rest } = props as Common & { children?: ReactNode; icon?: IconName; iconEnd?: IconName; iconOnly?: IconName };
  const off = !!disabled || busy;
  const cls = `ui-btn ui-btn--${variant} ui-btn--${size}${iconOnly ? " ui-btn--icon" : ""}${busy ? " is-busy" : ""}`;
  return <button {...rest} type={type} className={cls} aria-busy={busy || undefined} aria-disabled={off || undefined} title={(disabled && disabledReason) || rest.title}
    // aria-disabled instead of disabled keeps the button focusable so the reason can be read; the click is swallowed here.
    onClick={off ? (e) => e.preventDefault() : onClick}>
    {busy ? <Icon name="loader-circle" className="ui-spin" /> : iconOnly ? <Icon name={iconOnly} /> : icon && <Icon name={icon} />}
    {!iconOnly && <span>{children}</span>}
    {!iconOnly && iconEnd && !busy && <Icon name={iconEnd} />}
    {disabled && disabledReason && <span className="ui-sr">{disabledReason}</span>}
  </button>;
}
