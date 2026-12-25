import { Seg, FontSelect, FontUploads, CalendarSetting, AltText } from "./SettingsPanel.tsx";
import { Button } from "../ui/index.ts";
import { useState } from "react";
import { contrastWarnings } from "../../../../packages/core/src/contrast.ts";

export function DesignPanel({ design, onChange, themeId, onRefresh }: { design: Record<string, any>; onChange: (p: Record<string, unknown>) => void; themeId: string; onRefresh: () => Promise<void> }) {
  const color = (k: string, label: string) => <label className="color">{label}<input type="color" value={design[k]} onChange={(e) => onChange({ [k]: e.target.value })} /></label>;
  const seg = (k: string, label: string, opts: string[]) => <Seg label={label} value={design[k]} f={{ key: k, kind: "enum", options: opts } as any} onPick={(v) => onChange({ [k]: v })} />;
  const btn = (patch: Record<string, unknown>) => onChange({ button: { ...design.button, ...patch } });
  const [css, setCss] = useState<string>(design.customCss);
  return (
    <div className="panel">
      <h2>Design system</h2>
      <details open><summary>Colors</summary><div className="fgrid">{color("brand", "Brand")}{color("bg", "Background")}{color("text", "Text")}{color("muted", "Muted")}{color("surface", "Surface")}</div>
        {(() => { const w = contrastWarnings(design as any); return w.length ? <div className="contrast-warn" role="status"><b>Hard to read for some visitors</b><ul>{w.map((x) => <li key={x.id}>{x.message}</li>)}</ul><p className="hint">Darken the text or muted colour, or lighten the background. 4.5:1 is the WCAG AA minimum for normal text.</p></div> : null; })()}</details>
      <details open><summary>Shape & spacing</summary>
        <label>Corner radius ({design.radius}px)<input type="range" min={0} max={32} value={design.radius} onChange={(e) => onChange({ radius: Number(e.target.value) })} /></label>
        {seg("spacing", "Spacing", ["compact", "normal", "relaxed"])}{seg("shadow", "Shadow", ["none", "soft", "strong"])}{seg("cardImage", "Card image", ["top", "left", "right", "cover"])}{seg("titleAlign", "Title alignment", ["start", "center"])}</details>
      <details><summary>Fonts</summary>
        <FontSelect label="Heading" role="heading" value={design.fontHeading} uploads={design.fonts ?? []} onPick={(v) => onChange({ fontHeading: v })} />
        <FontSelect label="Body" role="body" value={design.fontBody} uploads={design.fonts ?? []} onPick={(v) => onChange({ fontBody: v })} />
        <FontUploads design={design} onChange={onChange} />
        <p className="hint">Ghost fonts are saved to the site's Typography settings when you deploy, and Ghost loads them for visitors (the editor preview shows a similar fallback). System fonts need nothing. A font chosen in Ghost Admin (Design → Typography) overrides these.</p></details>
      <details><summary>Events calendar</summary>
        <CalendarSetting value={design.calendar ?? { google: "", limit: 10, holidays: false }} onChange={(c) => onChange({ calendar: c })} />
      </details>
      <details><summary>SEO</summary>
        <AltText themeId={themeId} onRefresh={onRefresh} />
        <label className="check"><input type="checkbox" checked={design.seo?.breadcrumbs ?? true} onChange={(e) => onChange({ seo: { ...design.seo, breadcrumbs: e.target.checked } })} /> Breadcrumb data on posts, pages and tag pages</label>
        <label className="check"><input type="checkbox" checked={design.seo?.faqSchema ?? true} onChange={(e) => onChange({ seo: { ...design.seo, faqSchema: e.target.checked } })} /> FAQ data from FAQ sections</label>
        <label className="check"><input type="checkbox" checked={!!design.seo?.blogPageMeta} onChange={(e) => onChange({ seo: { ...design.seo, blogPageMeta: e.target.checked } })} /> Own search title and description for the /blog/ page</label>
        {design.seo?.blogPageMeta && <>
          <label>Search title ({(design.seo.blogMetaTitle ?? "").length}/60, at least 10)<input maxLength={60} defaultValue={design.seo.blogMetaTitle ?? ""} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (design.seo?.blogMetaTitle ?? "") && (v === "" || v.length >= 10)) onChange({ seo: { ...design.seo, blogMetaTitle: v } }); }} /></label>
          <label>Meta description ({(design.seo.blogMetaDescription ?? "").length}/160, at least 50)<textarea rows={3} maxLength={160} defaultValue={design.seo.blogMetaDescription ?? ""} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (design.seo?.blogMetaDescription ?? "") && (v === "" || v.length >= 50)) onChange({ seo: { ...design.seo, blogMetaDescription: v } }); }} /></label>
          <p className="hint">On deploy, with “Also apply this theme’s routes” ticked, the theme makes sure a published Ghost page with the slug <code>blog</code> exists and sets only its search title and description (never its content, and never to an empty value). Without the routes option the /blog/ title does not change.</p></>}
        <label>robots.txt<textarea key={design.seo?.robots ?? ""} rows={6} spellCheck={false} placeholder="Leave empty to keep Ghost's own robots.txt" defaultValue={design.seo?.robots ?? ""} onBlur={(e) => e.target.value !== (design.seo?.robots ?? "") && onChange({ seo: { ...design.seo, robots: e.target.value } })} /></label>
        <Button variant="link" onClick={() => onChange({ seo: { ...design.seo, robots: "User-agent: *\nSitemap: %SITE_URL%/sitemap.xml\nDisallow: /ghost/\nDisallow: /email/\nDisallow: /r/" } })}>Insert Ghost's usual rules</Button>
        <p className="hint">A robots.txt here replaces Ghost's own. <code>%SITE_URL%</code> becomes your site's address when the theme is built.</p></details>
      <details><summary>Site icons</summary>
        <p className="hint">Ghost already makes the favicon and Apple touch icon from your publication icon (upload at least 512×512 in <i>Ghost settings</i>) and the theme sets the browser colour from the brand.</p>
        <label className="check"><input type="checkbox" checked={!!design.icons?.webManifest} onChange={(e) => onChange({ icons: { ...design.icons, webManifest: e.target.checked } })} /> Web app manifest (served at /manifest/: name, colours and icon)</label>
        {design.icons?.webManifest && <p className="hint">Needs the routes file: tick “Also apply this theme’s routes” when you deploy.</p>}
        <label className="check"><input type="checkbox" checked={design.icons?.svg === "monogram"} onChange={(e) => onChange({ icons: { ...design.icons, svg: e.target.checked ? "monogram" : "off" } })} /> SVG icon: letters on the brand colour (replaces your publication icon in browsers that prefer SVG)</label>
        {design.icons?.svg === "monogram" && <label>Letters (1–2, blank = first letter of the theme name)<input maxLength={2} defaultValue={design.icons?.letter ?? ""} onBlur={(e) => onChange({ icons: { ...design.icons, letter: e.target.value.replace(/[<>&"'\\]/g, "") } })} /></label>}</details>
      <details><summary>Cookie consent</summary>
        <label className="check"><input type="checkbox" checked={!!design.consent?.enabled} onChange={(e) => onChange({ consent: { ...design.consent, enabled: e.target.checked } })} /> Ask visitors before analytics or ad cookies (Google Consent Mode v2)</label>
        {design.consent?.enabled && <>
          <label>Message<textarea rows={3} defaultValue={design.consent.text} onBlur={(e) => onChange({ consent: { ...design.consent, text: e.target.value } })} /></label>
          <label>Accept button<input defaultValue={design.consent.accept} onBlur={(e) => onChange({ consent: { ...design.consent, accept: e.target.value } })} /></label>
          <label>Reject button<input defaultValue={design.consent.reject} onBlur={(e) => onChange({ consent: { ...design.consent, reject: e.target.value } })} /></label>
          <label>Reopen link<input defaultValue={design.consent.settingsLabel} onBlur={(e) => onChange({ consent: { ...design.consent, settingsLabel: e.target.value } })} /></label>
          <label>Privacy link text<input defaultValue={design.consent.policyLabel} onBlur={(e) => onChange({ consent: { ...design.consent, policyLabel: e.target.value } })} /></label>
          <label>Privacy link address<input defaultValue={design.consent.policyUrl} placeholder="/privacy/" onBlur={(e) => onChange({ consent: { ...design.consent, policyUrl: e.target.value } })} /></label></>}
        <p className="hint">Everything starts denied until the visitor accepts. Google tags honour this automatically. For other scripts in Code injection, write <code>{'<script type="text/plain" data-gb-consent="analytics">'}</code> and it runs only after Accept. This is a tool, not legal advice: check what your region requires.</p></details>
      <details><summary>Buttons</summary>
        <label>Size<select value={design.button.size} onChange={(e) => btn({ size: e.target.value })}>{["sm", "md", "lg"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Hover<select value={design.button.hover} onChange={(e) => btn({ hover: e.target.value })}>{["none", "lift", "zoom", "invert"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Corners<select value={design.button.corners ?? "theme"} onChange={(e) => btn({ corners: e.target.value })}>{["theme", "square", "pill"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={!!design.button.arrow} onChange={(e) => btn({ arrow: e.target.checked })} /> Arrow after label</label>
        <label className="check"><input type="checkbox" checked={design.button.uppercase} onChange={(e) => btn({ uppercase: e.target.checked })} /> Uppercase</label></details>
      <details><summary>Dark mode & direction</summary>
        {seg("darkMode", "Dark mode", ["off", "auto", "toggle"])}
        <label className="check"><input type="checkbox" checked={design.rtl} onChange={(e) => onChange({ rtl: e.target.checked })} /> Right-to-left</label></details>
      <details><summary>Images</summary><label className="check"><input type="checkbox" checked={design.showCredits !== false} onChange={(e) => onChange({ showCredits: e.target.checked })} /> Show photo credits (photographer / source)</label><p className="muted small">Credits are saved with each library image and shown under the picture. Photo providers ask for them.</p></details>
      <details><summary>Custom CSS</summary><textarea rows={8} value={css} onChange={(e) => setCss(e.target.value)} onBlur={() => onChange({ customCss: css })} /></details>
    </div>
  );
}
