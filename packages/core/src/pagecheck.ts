/**
 * The checks behind "Phone check" and `scripts/sweep.cjs`: run inside a rendered page and report what would trouble a visitor on a small screen.
 * It is shipped as SOURCE TEXT (a function body taking `scope` and `win`) so the editor can run it against a preview iframe, and the sweep can run it in Chromium, from one definition.
 * Plain JavaScript on purpose: no TypeScript helpers, no template literals, nothing that depends on this file's imports.
 */
export interface PageFinding { kind: "overflow" | "contrast" | "small-target" | "small-text"; message: string; sectionId: string | null; sectionType: string | null }
export interface PageCheckResult { sideways: boolean; scrollWidth: number; clientWidth: number; findings: PageFinding[]; empty: boolean }

export const PAGE_CHECK_BODY = String.raw`
var doc = win.document, out = { sideways: false, scrollWidth: doc.documentElement.scrollWidth, clientWidth: doc.documentElement.clientWidth, findings: [], empty: false };
out.sideways = out.scrollWidth > out.clientWidth;
var root = scope || doc.body; if (!root || !root.querySelector) { out.empty = true; return out; }
var seen = {};
function add(kind, message, el) {
  var sec = el.closest ? el.closest("[data-gb-id], .gb-section") : null; var id = sec ? sec.getAttribute("data-gb-id") : null; var type = null;
  if (sec) { var m = /gb-s-([a-z0-9-]+)/.exec(sec.className || ""); type = sec.getAttribute("data-gb-type") || (m ? m[1] : null); }
  var key = kind + "|" + message; if (seen[key]) return; seen[key] = 1; if (out.findings.length < 60) out.findings.push({ kind: kind, message: message, sectionId: id, sectionType: type });
}
function lum(c) { function f(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); } return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
var cv = doc.createElement("canvas"); cv.width = cv.height = 1; var cx = cv.getContext("2d", { willReadFrequently: true });
function parse(s) {
  if (!s || s === "transparent") return null; var m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) { var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); var d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
}
var worst = false;
// A header laid over the page (overlay) is judged against whatever is painted under it, not the page behind that.
function under(el) {
  var hv = el.closest && el.closest(".gb-hov"); if (!hv || !doc.elementsFromPoint) return null;
  var r = el.getBoundingClientRect(), hits = doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  for (var k = 0; k < hits.length; k++) { var h = hits[k]; if (!hv.contains(h) && h !== doc.documentElement && h !== doc.body) return h; }
  return null;
}
function bgOf(el) {
  worst = false;
  for (var e = under(el) || el; e; e = e.parentElement) { var cs = win.getComputedStyle(e);
    // Text over a picture or video: judge it against the brightest picture possible (pure white) under the section's darkening overlay.
    if (e.classList && e.classList.contains("gb-has-bgm")) { var sh = e.querySelector(".gb-bgm-shade"); var sc = sh && parse(win.getComputedStyle(sh).backgroundColor); var v = Math.round(255 * (1 - (sc ? sc[3] : 0))); worst = true; return [v, v, v, 1]; }
    if (cs.backgroundImage && cs.backgroundImage !== "none") return null; var c = parse(cs.backgroundColor); if (c && c[3] >= 0.99) return c; }
  return parse(win.getComputedStyle(doc.body).backgroundColor) || [255, 255, 255, 1];
}
function labelled(el) { var ls = el.labels; if (!ls) return false; for (var k = 0; k < ls.length; k++) { var lr = ls[k].getBoundingClientRect(); if (lr.width >= 24 && lr.height >= 24) return true; } return false; }
  function name(el) { return el.tagName.toLowerCase() + (el.className && typeof el.className === "string" && el.className.split(" ")[0] ? "." + el.className.split(" ")[0] : ""); }
var all = root.querySelectorAll("*");
for (var i = 0; i < all.length; i++) {
  var el = all[i], cs = win.getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden" || (el.closest && el.closest("[hidden], .gb-sr, .gb-hp"))) continue;
  var r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
  var scroll = false; for (var p = el.parentElement; p && p !== doc.body; p = p.parentElement) { var o = win.getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") { scroll = true; break; } }
  if (!scroll && r.right > win.innerWidth + 1) add("overflow", name(el) + " runs off the right edge (" + Math.round(r.right) + "px on a " + win.innerWidth + "px screen)", el);
  var own = false; for (var n = el.firstChild; n; n = n.nextSibling) { if (n.nodeType === 3 && n.textContent.trim().length > 1) { own = true; break; } }
  if (own) {
    var fg = parse(cs.color), bg = bgOf(el), px = parseFloat(cs.fontSize);
    if (fg && bg && fg[3] > 0.5) { var L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); var large = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700); if (ratio < (large ? 3 : 4.5)) add("contrast", "“" + el.textContent.trim().slice(0, 28) + "” is hard to read (" + ratio.toFixed(2) + ":1, needs " + (large ? "3" : "4.5") + ":1" + (worst ? " if the picture is very bright: raise Overlay" : "") + ")", el); }
    if (px < 11) add("small-text", "“" + el.textContent.trim().slice(0, 28) + "” is very small (" + Math.round(px * 10) / 10 + "px)", el);
  }
  if ((el.tagName === "BUTTON" || el.tagName === "INPUT" || (el.classList && el.classList.contains("gb-btn"))) && el.type !== "hidden" && el.type !== "checkbox" && (r.width < 24 || r.height < 24) && !labelled(el)) add("small-target", name(el) + " is hard to tap (" + Math.round(r.width) + "×" + Math.round(r.height) + "px; 24px is the minimum)", el);
}
return out;
`;

/** Run the checks in this window (the editor passes a preview iframe's window). */
export function runPageChecks(win: Window, scope?: Element | null): PageCheckResult {
  return new Function("scope", "win", PAGE_CHECK_BODY)(scope ?? null, win) as PageCheckResult;
}
