/** The editor's own colour theme (not the themes it builds): Auto follows the system, or the person picks Light or Dark. Kept in this browser only. */
export type UiTheme = "auto" | "light" | "dark";
const KEY = "gb-ui-theme";
export const getUiTheme = (): UiTheme => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "auto"; } catch { return "auto"; } };
export function applyUiTheme(t: UiTheme) {
  if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
  try { if (t === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* storage blocked: the choice lasts until reload */ }
}
