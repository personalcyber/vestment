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

/** Auto / Light / Dark for the editor itself. */
export function ThemePicker() {
  const [v, setV] = useState<UiTheme>(getUiTheme());
  return <label className="themepick">Colours<select aria-label="Editor colour theme" value={v} onChange={(e) => { const t = e.target.value as UiTheme; setV(t); applyUiTheme(t); }}><option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option></select></label>;
}

/** The trademark line Ghost's guidelines ask for; shown at the foot of every signed-out and signed-in screen. */
export function LegalFooter() {
  return <footer className="legal small muted">Ghost is a trademark of Ghost Foundation - <a href="https://ghost.org" target="_blank" rel="noreferrer">https://ghost.org</a>. Vestment is an independent tool and is not made or endorsed by Ghost.<ThemePicker /></footer>;
}
