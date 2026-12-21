import { useState } from "react";
import { applyUiTheme, getUiTheme, type UiTheme } from "./uiTheme.ts";

/** The Vestment mark: a plain serif "V" in candle gold. A word mark only: no imagery, and nothing that suggests Ghost made or endorses it. Decorative beside the product name, so hidden from screen readers. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="gb-logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="12" fill="#14110d" />
      <text x="32" y="46" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontSize="44" fontWeight="600" fill="#d9b25f">V</text>
    </svg>
  );
}

/** Colour theme button for the top bar: one click cycles Auto, Light, Dark. The icon shows the current choice. */
const NEXT: Record<UiTheme, UiTheme> = { auto: "light", light: "dark", dark: "auto" };
const NAME: Record<UiTheme, string> = { auto: "Auto (follows your system)", light: "Light", dark: "Dark" };
const ICON: Record<UiTheme, React.JSX.Element> = {
  auto: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" /></>,
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  dark: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z" />,
};
export function ThemePicker({ className = "", text }: { className?: string; text?: string }) {
  const [v, setV] = useState<UiTheme>(getUiTheme());
  const label = `Colour theme: ${NAME[v]}. Switch to ${NAME[NEXT[v]]}.`;
  return <button type="button" className={`themebtn ${className}`.trim()} aria-label={label} title={label} onClick={() => { const t = NEXT[v]; setV(t); applyUiTheme(t); }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICON[v]}</svg>{text && <span className="lbl">{text}</span>}</button>;
}

/** The trademark line Ghost's guidelines ask for; shown at the foot of every signed-out and signed-in screen. */
export function LegalFooter() {
  return <footer className="legal small muted">Ghost is a trademark of Ghost Foundation - <a href="https://ghost.org" target="_blank" rel="noreferrer">https://ghost.org</a>. Vestment is an independent tool and is not made or endorsed by Ghost.</footer>;
}
