import { DesignSystem, Theme, type PageType, type Section } from "./model.ts";
import { mk } from "./commands.ts";

export interface TemplateInfo { id: string; name: string; description: string; tags: string[] }
interface TemplateDef extends TemplateInfo { build(name: string, slug: string): Theme }

type Pages = Record<PageType, Section[]>;
/** Archive/post/error pages shared by every template; templates override pieces to match their look. */
function standardPages(o: { home: Section[]; posts?: Section[]; feed?: Record<string, unknown>; postAlign?: "left" | "center"; progress?: boolean; sidebar?: Record<string, unknown> }): Pages {
  const feed = (extra: Record<string, unknown> = {}) => mk("post-feed", { ...(o.feed ?? {}), ...extra });
  return {
    home: o.home,
    posts: o.posts ?? [feed({ title: "All posts" })],
    post: [mk("post-header", { align: o.postAlign ?? "left", ...(o.sidebar ? { paddingBottom: 0 } : {}) }), o.sidebar ? mk("post-sidebar", { progressBar: o.progress ?? true, paddingTop: 24, ...o.sidebar }) : mk("post-content", { progressBar: o.progress ?? true })],
    page: [mk("post-header", { showTags: false, showAuthor: false, align: o.postAlign ?? "left" }), mk("post-content", { showShare: false, progressBar: false })],
    tag: [mk("archive-header"), feed()],
    author: [mk("archive-header"), feed()],
    error: [mk("not-found")],
  };
}
const theme = (name: string, slug: string, design: Record<string, unknown>, pages: Pages, header: Record<string, unknown> = {}, footer: Record<string, unknown> = {}) =>
  Theme.parse({ name, slug, design: DesignSystem.parse(design), header: mk("header", header), footer: mk("footer", footer), pages, strings: {}, ghostSettings: ["brand_color"], menu: null, redirects: [] });

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Helvetica Neue", Arial, system-ui, sans-serif';

export const TEMPLATES: TemplateDef[] = [
  {
    id: "blank", name: "Blank", description: "Start from scratch: header, footer and the pages Ghost requires. Nothing else.", tags: ["Minimal"],
    build: (n, s) => theme(n, s, {}, standardPages({ home: [] }), { showSearch: false, showSubscribe: false }, { poweredBy: true }),
  },
  {
    id: "starter", name: "Simple site", description: "A friendly all-rounder: hero, features, latest posts and a sign-up call to action.", tags: ["General", "Blog"],
    build: (n, s) => theme(n, s, {}, standardPages({ home: [mk("hero"), mk("features"), mk("post-feed", { title: "Latest posts" }), mk("cta")] })),
  },
  {
    id: "newsletter", name: "Newsletter", description: "An editorial, serif look for a weekly email publication, with past issues front and centre.", tags: ["Newsletter", "Writing"],
    build: (n, s) => theme(n, s, { brand: "#c2410c", bg: "#fffaf5", text: "#1c1917", muted: "#78716c", surface: "#fff1e6", fontHeading: SERIF, fontBody: SERIF, radius: 4, shadow: "none", spacing: "relaxed", darkMode: "auto", button: { size: "lg", weight: 600, uppercase: false, hover: "none" } },
      standardPages({ postAlign: "center", feed: { layout: "list", showImage: false }, home: [
        mk("hero", { eyebrow: "A weekly letter", title: "Thoughtful reading, delivered every Sunday", subtitle: "One considered essay, a few good links, and nothing else. Free to read, easy to leave.", primaryLabel: "Subscribe free", secondaryLabel: "Read the archive", secondaryUrl: "/blog/", height: "medium", background: "surface" }),
        mk("stats", { items: [{ value: "12,400", label: "Subscribers" }, { value: "Weekly", label: "Every Sunday" }, { value: "4 min", label: "Average read" }] }),
        mk("post-feed", { title: "Recent issues", layout: "list", showImage: false, width: "narrow" }),
        mk("testimonials", { title: "Kind words", background: "surface" }),
        mk("newsletter", { title: "Join 12,400 readers", text: "No spam. One email a week.", width: "narrow" }),
      ] }), { height: "slim", showSearch: false }),
  },
  {
    id: "magazine", name: "Magazine", description: "A dense, news-style front page with a bold masthead, announcement strip and story grid.", tags: ["Magazine", "News"],
    build: (n, s) => theme(n, s, { brand: "#dc2626", bg: "#ffffff", text: "#0a0a0a", muted: "#525252", surface: "#f5f5f5", fontHeading: SANS, fontBody: SANS, radius: 0, shadow: "none", spacing: "compact", darkMode: "toggle", button: { size: "md", weight: 700, uppercase: true, hover: "none" } },
      standardPages({ feed: { columns: 3, showExcerpt: true }, sidebar: { side: "right", widgets: [{ type: "recent", title: "Latest stories" }, { type: "topics", title: "Topics" }, { type: "share", title: "Share this story" }, { type: "subscribe", title: "The morning briefing", text: "The five stories that matter.", label: "Subscribe" }] }, home: [
        mk("banner", { text: "Breaking: our investigation into the city budget is live.", linkLabel: "Read now", linkUrl: "/blog/" }),
        mk("post-feed", { title: "Top stories", columns: 3 }),
        mk("stats", { title: "", items: [{ value: "1.2M", label: "Monthly readers" }, { value: "40+", label: "Contributors" }, { value: "Since 2014", label: "Independent" }], background: "surface" }),
        mk("post-feed", { title: "More to read", columns: 2, pagination: "none" }),
        mk("newsletter", { title: "The morning briefing", text: "The five stories that matter, before breakfast.", background: "surface" }),
      ] }), { height: "tall", sticky: true }),
  },
  {
    id: "blog", name: "Personal blog", description: "A warm, personal home: a short intro with your photo, recent writing and an about section.", tags: ["Blog", "Personal"],
    build: (n, s) => theme(n, s, { brand: "#0d9488", bg: "#fdfdfc", text: "#1f2937", muted: "#6b7280", surface: "#f0fdfa", radius: 14, shadow: "soft", spacing: "normal", darkMode: "toggle", button: { size: "md", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ feed: { layout: "list" }, sidebar: { side: "right", widgets: [{ type: "about" }, { type: "toc", title: "On this page" }, { type: "recent", title: "More writing" }, { type: "subscribe", title: "Get new posts by email", text: "Occasional, never noisy.", label: "Subscribe" }] }, home: [
        mk("split", { eyebrow: "Hello", title: "I'm Alex, and I write about building things", text: "Notes on software, design and the people who make them. I publish most weeks.", buttonLabel: "Read the blog", buttonUrl: "/blog/", imageSide: "right", titleLevel: 1 }),
        mk("post-feed", { title: "Recent writing", layout: "list", columns: 2 }),
        mk("text", { title: "About", text: "I'm a designer and developer based somewhere sunny.\n\nThis site is where I think out loud. If something here helps you, say hi.", background: "surface" }),
        mk("newsletter", { title: "Get new posts by email", text: "Occasional, never noisy." }),
      ] })),
  },
  {
    id: "saas", name: "Product landing", description: "A marketing page for a product or service: logos, features, how it works, pricing and FAQ.", tags: ["Marketing", "Landing page"],
    build: (n, s) => theme(n, s, { brand: "#4f46e5", bg: "#ffffff", text: "#0f172a", muted: "#64748b", surface: "#f1f5f9", radius: 12, shadow: "soft", spacing: "relaxed", darkMode: "toggle", button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ home: [
        mk("hero", { eyebrow: "New: version 2.0", title: "The faster way to run your business", titleLevel: 1, subtitle: "Everything your team needs in one place. Set up in minutes, loved for years.", primaryLabel: "Start free trial", secondaryLabel: "Book a demo", secondaryUrl: "#pricing", align: "left", height: "large", background: "gradient" }),
        mk("logos", { title: "Trusted by teams at" }),
        mk("features", { title: "Built for how you work", columns: 3, items: [
          { icon: "⚡", title: "Lightning fast", text: "Pages load instantly, everywhere." }, { icon: "🔒", title: "Secure by default", text: "Your data stays yours." }, { icon: "📈", title: "Grow with insight", text: "Know what works." },
          { icon: "🤝", title: "Made for teams", text: "Share and collaborate." }, { icon: "🔌", title: "Plays well with others", text: "Connect your tools." }, { icon: "💬", title: "Human support", text: "Real people, real answers." }] }),
        mk("steps", { background: "surface" }),
        mk("testimonials", { title: "Customers love it" }),
        mk("pricing", { anchor: "pricing", title: "Simple pricing", plans: [
          { name: "Starter", price: "$0", period: "", features: ["1 project", "Community support"], buttonLabel: "Get started", tierSlug: "free", url: "", badge: "" },
          { name: "Pro", price: "$12", period: "/month", features: ["Unlimited projects", "Priority support", "Analytics"], buttonLabel: "Go Pro", tierSlug: "", url: "", badge: "Most popular" },
          { name: "Team", price: "$39", period: "/month", features: ["Everything in Pro", "Roles & permissions", "SSO"], buttonLabel: "Contact us", tierSlug: "", url: "", badge: "" }] }),
        mk("faq"), mk("cta", { title: "Ready to get started?", text: "Try it free for 14 days. No credit card needed.", buttonLabel: "Start free trial", background: "brand" }),
      ] }), { subscribeLabel: "Start free" }),
  },
  {
    id: "portfolio", name: "Portfolio", description: "A dark, confident showcase for a creative: big intro, selected work, numbers and an invitation to get in touch.", tags: ["Portfolio", "Creative"],
    build: (n, s) => theme(n, s, { brand: "#f59e0b", bg: "#0b0b0f", text: "#f4f4f5", muted: "#a1a1aa", surface: "#16161d", radius: 8, shadow: "strong", spacing: "relaxed", darkMode: "off", fontHeading: '"Avenir Next", "Segoe UI", system-ui, sans-serif', fontBody: '"Avenir Next", "Segoe UI", system-ui, sans-serif', button: { size: "lg", weight: 700, uppercase: false, hover: "zoom" } },
      standardPages({ home: [
        mk("hero", { title: "I design brands and digital products", titleLevel: 1, subtitle: "Independent designer. Currently booking projects for next quarter.", primaryLabel: "See my work", primaryUrl: "#work", secondaryLabel: "Get in touch", secondaryUrl: "mailto:hello@example.com", align: "left", height: "full", reveal: "up" }),
        mk("split", { anchor: "work", eyebrow: "Selected work", title: "Harbour Coffee", text: "A full brand identity and website for a neighbourhood roaster. Strategy, naming, packaging and a bold, warm visual language.", buttonLabel: "View the case study", buttonUrl: "/harbour-coffee/", imageSide: "left", reveal: "fade" }),
        mk("split", { eyebrow: "Selected work", title: "Northwind Health", text: "A calm, accessible product design system for a health-tech start-up, from first sketch to shipped app.", buttonLabel: "View the case study", buttonUrl: "/northwind/", imageSide: "right", reveal: "fade" }),
        mk("stats", { items: [{ value: "12", label: "Years of experience" }, { value: "80+", label: "Projects shipped" }, { value: "4", label: "Industry awards" }], background: "surface" }),
        mk("testimonials", { title: "Kind words" }),
        mk("cta", { title: "Have a project in mind?", text: "I'd love to hear about it.", buttonLabel: "Say hello", buttonUrl: "mailto:hello@example.com", background: "brand" }),
      ] }), { subscribeLabel: "Updates", showSearch: false }),
  },
  {
    id: "membership", name: "Membership publication", description: "Built to grow paid subscribers: tiers linked to Ghost, a comparison table, proof and FAQs.", tags: ["Membership", "Paid"],
    build: (n, s) => theme(n, s, { brand: "#7c3aed", bg: "#ffffff", text: "#18181b", muted: "#71717a", surface: "#faf5ff", radius: 10, shadow: "soft", spacing: "normal", darkMode: "toggle", button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ home: [
        mk("hero", { eyebrow: "Independent. Reader-funded.", title: "Journalism that works for its readers", titleLevel: 1, subtitle: "Join thousands of members who make this publication possible.", primaryLabel: "Become a member", height: "medium", background: "surface" }),
        mk("stats", { items: [{ value: "8,900", label: "Members" }, { value: "350+", label: "Members-only posts" }, { value: "No ads", label: "Ever" }] }),
        mk("post-feed", { title: "Free to read", columns: 3, pagination: "none" }),
        mk("pricing", { title: "Choose your membership", plans: [
          { name: "Free", price: "$0", period: "", features: ["Weekly newsletter", "Public posts"], buttonLabel: "Sign up", tierSlug: "free", url: "", badge: "" },
          { name: "Supporter", price: "$6", period: "/month", features: ["All members-only posts", "Comments", "Archive access"], buttonLabel: "Support us", tierSlug: "", url: "", badge: "Most popular" },
          { name: "Patron", price: "$20", period: "/month", features: ["Everything in Supporter", "Monthly live Q&A", "Your name on our supporters page"], buttonLabel: "Become a patron", tierSlug: "", url: "", badge: "" }] }),
        mk("comparison", { background: "surface" }),
        mk("testimonials", { title: "Members say" }),
        mk("faq", { items: [{ q: "Can I cancel any time?", a: "Yes. Cancel in one click from your account page." }, { q: "Where does the money go?", a: "Directly to the writers and editors who make this publication." }, { q: "Do you offer gift memberships?", a: "Yes, from the membership page." }] }),
        mk("newsletter", { title: "Not ready yet? Start with the free newsletter" }),
      ] })),
  },
];

export const templateInfos = (): TemplateInfo[] => TEMPLATES.map(({ id, name, description, tags }) => ({ id, name, description, tags }));
export function createFromTemplate(id: string, name: string, slug: string): Theme {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`Unknown template "${id}"`);
  return t.build(name, slug);
}
