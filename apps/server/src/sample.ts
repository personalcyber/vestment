/** Sample content (FR-GH-11). Everything we create carries this internal tag, and removal only ever touches things that carry it. */
export const INTERNAL_TAG = { name: "#gb-sample", slug: "hash-gb-sample" };
/** An unlikely-to-collide name; the slug is sent explicitly because Ghost would otherwise derive it from the name. */
export const TOPIC_TAG = { name: "Sample topic (demo)", slug: "gb-sample-topic" };

const BODY = (t: string) => `<p>This is sample content so you can see how <em>${t.toLowerCase()}</em> looks in your theme. Replace it with your own writing, or remove all sample posts from the editor in one click.</p><h2>A subheading</h2><p>Good layouts handle headings, <a href="#">links</a>, lists and quotes gracefully.</p><ul><li>First point</li><li>Second point</li><li>Third point</li></ul><blockquote>A short quote to test blockquote styling.</blockquote><p>Another paragraph follows, long enough to show line length and spacing in the reading column.</p>`;
const TITLES = ["Welcome to the new site", "How we plan our week", "Notes on calm software", "A beginner's guide to dark mode", "What we're reading this month", "Behind the scenes", "Five small habits that help", "Why we write", "Ideas worth revisiting", "Tools we use every day", "A short history of the web", "What's next"];

export function samplePosts(n: number, now = Date.now()) {
  return TITLES.slice(0, Math.max(1, Math.min(n, TITLES.length))).map((title, i) => ({
    title, html: BODY(title), custom_excerpt: "A short summary of this sample post, shown on archive pages and in search results.",
    published_at: new Date(now - (i + 1) * 3 * 24 * 3600 * 1000).toISOString(),
  }));
}
