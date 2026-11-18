// Generates real theme output (CSS, JS, rendered pages) for the browser test of the theme's own JavaScript.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createFromTemplate, renderPage, sampleData } from "@ghost-editor/core";

const out = process.argv[2]; mkdirSync(out, { recursive: true });
const CODE = `<p>Intro text.</p>
<pre><code class="language-js">// add numbers
const total = items.reduce((a, b) =&gt; a + b, 0); /* block
comment */
console.log("done", 42, \`tmpl\`);</code></pre>
<pre><code class="language-python"># python
def greet(name):
    return f"hi {name}"  # trailing</code></pre>
<pre><code class="language-html">&lt;!-- c --&gt;&lt;div class="x"&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;/div&gt;</code></pre>
<pre><code class="language-brainfuck">++[&gt;+&lt;-]</code></pre>
<pre><code>no language &lt;b&gt;bold&lt;/b&gt; &amp; stuff</code></pre>`;
const post = (html: string) => { const d = sampleData(); d.posts[0] = { ...d.posts[0], html }; return d; };

const base = () => createFromTemplate("blank", "Fixture", "fixture");
const b0 = base();
let t = b0;
const pc = b0.pages.post.find((s) => s.type === "post-content")!;
const variants: Record<string, any> = {
  "code-auto": { codeTheme: "auto" }, "code-ln": { codeTheme: "dark", codeLineNumbers: true, codeWrap: true }, "code-light": { codeTheme: "light" },
};
for (const [name, settings] of Object.entries(variants)) {
  const th = applyCommand(b0, { op: "updateSection", id: pc.id, settings });
  writeFileSync(`${out}/${name}.html`, renderPage(th, "post", { data: post(CODE), assetBase: "/assets/" }));
}
// feeds: load more, infinite, and the plain page links (paging lives on the posts page; the home page feed asks Ghost for the latest posts instead)
const onlyFeed = (settings: Record<string, unknown>) => { let x = base(); for (const sec of [...x.pages.posts]) x = applyCommand(x, { op: "removeSection", page: "posts", id: sec.id }); return applyCommand(x, { op: "addSection", page: "posts", type: "post-feed", settings }); };
t = onlyFeed({ pagination: "loadmore", title: "Feed" });
writeFileSync(`${out}/more.html`, renderPage(t, "posts", { assetBase: "/assets/" }));
t = onlyFeed({ pagination: "infinite", title: "Feed" });
writeFileSync(`${out}/infinite.html`, renderPage(t, "posts", { assetBase: "/assets/" }));
t = onlyFeed({ pagination: "pages", title: "Feed" });
writeFileSync(`${out}/pages.html`, renderPage(t, "posts", { assetBase: "/assets/" }));
t = applyCommand(createFromTemplate("starter", "F", "f"), { op: "updateDesign", patch: { darkMode: "toggle" } });
writeFileSync(`${out}/search.html`, renderPage(t, "home", { assetBase: "/assets/" }));
// galleries with a lightbox: LTR, RTL, translated labels, and a single-image gallery
const gal = (items: { image: string; alt: string }[], patch: Record<string, unknown> = {}, strings: Record<string, string> = {}) => {
  let g = applyCommand(base(), { op: "addSection", page: "home", type: "gallery", settings: { items } });
  if (Object.keys(patch).length) g = applyCommand(g, { op: "updateDesign", patch });
  for (const [k, v] of Object.entries(strings)) g = applyCommand(g, { op: "setString", key: k, value: v });
  return g;
};
const three = [{ image: "/img/1.png", alt: "One" }, { image: "/img/2.png", alt: "Two" }, { image: "/img/3.png", alt: "Three" }];
writeFileSync(`${out}/lightbox.html`, renderPage(gal(three), "home", { assetBase: "/assets/" }));
writeFileSync(`${out}/lightbox-rtl.html`, renderPage(gal(three, { rtl: true }), "home", { assetBase: "/assets/" }));
writeFileSync(`${out}/lightbox-es.html`, renderPage(gal(three, {}, { Close: "Cerrar", Next: "Siguiente", Previous: "Anterior", "Image viewer": "Visor de imágenes" }), "home", { assetBase: "/assets/" }));
writeFileSync(`${out}/lightbox-one.html`, renderPage(gal([three[0]]), "home", { assetBase: "/assets/" }));
t = applyCommand(t, { op: "addSection", page: "home", type: "gallery", settings: { items: three } }); // so the shared stylesheet includes the gallery + lightbox styles
const files = buildTheme(t).files;
writeFileSync(`${out}/screen.css`, files.get("assets/css/screen.css") as string); writeFileSync(`${out}/main.js`, files.get("assets/js/main.js") as string);
console.log("fixtures ok");
