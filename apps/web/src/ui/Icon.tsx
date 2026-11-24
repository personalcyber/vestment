import { CHROME_ICONS, type IconName } from "./icons.ts";

export type { IconName };

/** Editor chrome icon (Lucide, inline SVG). Decorative unless `label` is given. Sized by `size` px; colour follows the text. */
export function Icon({ name, size = 16, label, className = "" }: { name: IconName; size?: number; label?: string; className?: string }) {
  return <svg className={`ui-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
    // The markup is generated from Lucide by scripts/gen-icons.mjs, never user input.
    dangerouslySetInnerHTML={{ __html: CHROME_ICONS[name] }} />;
}
