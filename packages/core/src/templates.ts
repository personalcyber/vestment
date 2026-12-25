import { DesignSystem, Theme, type PageType, type Section } from "./model.ts";
import { mk } from "./commands.ts";

export interface TemplateInfo { id: string; name: string; description: string; tags: string[] }
interface TemplateDef extends TemplateInfo { build(name: string, slug: string): Theme }

type Pages = Record<PageType, Section[]>;
/** Archive/post/error pages shared by every template; templates override pieces to match their look. */
function standardPages(o: { home: Section[]; posts?: Section[]; feed?: Record<string, unknown>; postAlign?: "left" | "center"; postHeader?: Record<string, unknown>; progress?: boolean; sidebar?: Record<string, unknown> }): Pages {
  const feed = (extra: Record<string, unknown> = {}) => mk("post-feed", { ...(o.feed ?? {}), ...extra });
  return {
    home: o.home,
    posts: o.posts ?? [feed({ title: "All posts", titleLevel: 1 })],
    post: [mk("post-header", { align: o.postAlign ?? "left", ...(o.postHeader ?? {}), ...(o.sidebar ? { spaceBelow: 0 } : {}) }), o.sidebar ? mk("post-sidebar", { progressBar: o.progress ?? true, paddingTop: 24, ...o.sidebar }) : mk("post-content", { progressBar: o.progress ?? true })],
    page: [mk("post-header", { showTags: false, showAuthor: false, align: o.postAlign ?? "left", ...(o.postHeader ? { layout: o.postHeader.layout, titleSize: o.postHeader.titleSize } : {}) }), mk("post-content", { showShare: false, progressBar: false })],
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
    build: (n, s) => theme(n, s, { spacing: "compact", brand: "#4f46e5" }, standardPages({ postHeader: { dek: true }, home: [
      mk("hero", { eyebrow: "Welcome", title: "Build something people want to read", titleLevel: 1, subtitle: "A fast, beautiful publication powered by Ghost.", primaryLabel: "Get started", secondaryLabel: "Read the blog", secondaryUrl: "/blog/", background: "glow", visual: "orbs", height: "medium" }),
      mk("features", { eyebrow: "Why it works", title: "Everything you need", subtitle: "Start with the basics and add more as you grow." }),
      mk("post-feed", { title: "Latest posts" }),
      mk("faq-split", { title: "Questions, answered", text: "Short answers to the things people ask first.", buttonUrl: "/about/" }),
      mk("cta", { background: "brand" }),
    ] })),
  },
  {
    id: "newsletter", name: "Newsletter", description: "An editorial, serif look for a weekly email publication, with past issues front and centre.", tags: ["Newsletter", "Writing"],
    build: (n, s) => theme(n, s, { brand: "#c2410c", bg: "#fffaf5", text: "#1c1917", muted: "#6b645e", surface: "#fff1e6", fontHeading: SERIF, fontBody: SERIF, radius: 4, shadow: "none", spacing: "relaxed", darkMode: "auto", button: { size: "lg", weight: 600, uppercase: false, hover: "none" } },
      standardPages({ postAlign: "center", postHeader: { layout: "magazine", dek: true, byline: "avatar", titleSize: "large" }, feed: { layout: "list", showImage: false }, home: [
        mk("hero", { eyebrow: "A weekly letter", title: "Thoughtful reading, delivered every Sunday", subtitle: "One considered essay, a few good links, and nothing else. Free to read, easy to leave.", primaryLabel: "Subscribe free", secondaryLabel: "Read the archive", secondaryUrl: "/blog/", height: "small", background: "surface", visual: "orbs" }),
        mk("stats", { items: [{ value: "12,400", label: "Subscribers" }, { value: "Weekly", label: "Every Sunday" }, { value: "4 min", label: "Average read" }] }),
        mk("post-feed", { title: "Recent issues", layout: "list", showImage: false, width: "narrow" }),
        mk("testimonials", { title: "Kind words", background: "surface" }),
        mk("newsletter", { title: "Join 12,400 readers", text: "No spam. One email a week.", width: "narrow", frame: "contained", background: "gradient" }),
      ] }), { height: "slim", showSearch: false }),
  },
  {
    id: "magazine", name: "Magazine", description: "A dense, news-style front page with a bold masthead, announcement strip and story grid.", tags: ["Magazine", "News"],
    build: (n, s) => theme(n, s, { brand: "#c81e1e", bg: "#ffffff", text: "#0a0a0a", muted: "#525252", surface: "#f5f5f5", fontHeading: SANS, fontBody: SANS, radius: 0, shadow: "none", spacing: "compact", darkMode: "toggle", button: { size: "md", weight: 700, uppercase: true, hover: "none" } },
      standardPages({ postHeader: { layout: "magazine", dek: true, titleSize: "large", align: "left" }, feed: { columns: 3, showExcerpt: true }, sidebar: { side: "right", widgets: [{ type: "recent", title: "Latest stories" }, { type: "tags", title: "Tags" }, { type: "share", title: "Share this story" }, { type: "subscribe", title: "The morning briefing", text: "The five stories that matter.", label: "Subscribe" }] }, home: [
        mk("banner", { text: "Breaking: our investigation into the city budget is live.", linkLabel: "Read now", linkUrl: "/blog/", spaceAbove: 0.25, spaceBelow: 0.25 }),
        mk("headline-ticker", { label: "Latest" }),
        mk("editorial-grid", { title: "Top stories" }),
        mk("stats", { title: "", items: [{ value: "1.2M", label: "Monthly readers" }, { value: "40+", label: "Contributors" }, { value: "Since 2014", label: "Independent" }], background: "surface" }),
        mk("post-feed", { title: "More to read", columns: 2, pagination: "none" }),
        mk("newsletter", { title: "The morning briefing", text: "The five stories that matter, before breakfast.", background: "surface" }),
      ] }), { height: "tall", sticky: true }),
  },
  {
    id: "blog", name: "Personal blog", description: "A warm, personal home: a short intro with your photo, recent writing and an about section.", tags: ["Blog", "Personal"],
    build: (n, s) => theme(n, s, { brand: "#0f766e", bg: "#fdfdfc", text: "#1f2937", muted: "#6b7280", surface: "#f0fdfa", radius: 14, shadow: "soft", spacing: "normal", darkMode: "toggle", button: { size: "md", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ postHeader: { layout: "split-left", dek: true, byline: "avatar" }, feed: { layout: "list" }, sidebar: { side: "right", widgets: [{ type: "about" }, { type: "toc", title: "On this page" }, { type: "recent", title: "More writing" }, { type: "subscribe", title: "Get new posts by email", text: "Occasional, never noisy.", label: "Subscribe" }] }, home: [
        mk("split", { eyebrow: "Hello", title: "I'm Alex, and I write about building things", text: "Notes on software, design and the people who make them. I publish most weeks.", buttonLabel: "Read the blog", buttonUrl: "/blog/", imageSide: "right", titleLevel: 1 }),
        mk("post-feed", { title: "Recent writing", layout: "list", cardImage: "left", limit: 4 }),
        mk("text", { title: "About", text: "I'm a designer and developer based somewhere sunny.\n\nThis site is where I think out loud. If something here helps you, say hi.", background: "surface" }),
        mk("newsletter", { title: "Get new posts by email", text: "Occasional, never noisy.", frame: "contained", background: "gradient" }),
      ] })),
  },
  {
    id: "saas", name: "Product landing", description: "A marketing page for a product or service: logos, features, how it works, pricing and FAQ.", tags: ["Marketing", "Landing page"],
    build: (n, s) => theme(n, s, { brand: "#4f46e5", bg: "#ffffff", text: "#0f172a", muted: "#566478", surface: "#f1f5f9", radius: 12, shadow: "soft", spacing: "compact", darkMode: "toggle", button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ postHeader: { layout: "tinted" }, home: [
        mk("hero", { eyebrow: "New: version 2.0", title: "The faster way to run your business", titleLevel: 1, subtitle: "Everything your team needs in one place. Set up in minutes, loved for years.", primaryLabel: "Start free trial", secondaryLabel: "Book a demo", secondaryUrl: "#pricing", align: "left", height: "large", background: "gradient", visual: "window" }),
        mk("logo-ticker", { title: "Trusted by teams at" }),
        mk("features", { eyebrow: "Features", title: "Built for how you work", subtitle: "Everything is included from day one.", columns: 3, items: [
          { markIcon: "zap", icon: "", title: "Lightning fast", text: "Pages load instantly, everywhere." }, { markIcon: "lock", icon: "", title: "Secure by default", text: "Your data stays yours." }, { markIcon: "trending-up", icon: "", title: "Grow with insight", text: "Know what works." },
          { markIcon: "users", icon: "", title: "Made for teams", text: "Share and collaborate." }, { markIcon: "puzzle", icon: "", title: "Plays well with others", text: "Connect your tools." }, { markIcon: "message-circle", icon: "", title: "Human support", text: "Real people, real answers." }] }),
        mk("steps", { background: "surface" }),
        mk("testimonials", { title: "Customers love it" }),
        mk("pricing", { anchor: "pricing", title: "Simple pricing", plans: [
          { name: "Starter", price: "$0", period: "", features: ["1 project", "Community support"], buttonLabel: "Get started", tierSlug: "free", url: "", badge: "" },
          { name: "Pro", price: "$12", period: "/month", features: ["Unlimited projects", "Priority support", "Analytics"], buttonLabel: "Go Pro", tierSlug: "", url: "", badge: "Most popular" },
          { name: "Team", price: "$39", period: "/month", features: ["Everything in Pro", "Roles & permissions", "SSO"], buttonLabel: "Contact us", tierSlug: "", url: "", badge: "" }] }),
        mk("faq-split", { title: "Frequently asked questions", buttonUrl: "#" }), mk("cta", { title: "Ready to get started?", text: "Try it free for 14 days. No credit card needed.", buttonLabel: "Start free trial", background: "brand" }),
      ] }), { subscribeLabel: "Start free" }),
  },
  {
    id: "portfolio", name: "Portfolio", description: "A dark, confident showcase for a creative: big intro, selected work, numbers and an invitation to get in touch.", tags: ["Portfolio", "Creative"],
    build: (n, s) => theme(n, s, { brand: "#f59e0b", bg: "#0b0b0f", text: "#f4f4f5", muted: "#a1a1aa", surface: "#16161d", radius: 8, shadow: "strong", spacing: "normal", darkMode: "off", fontHeading: '"Avenir Next", "Segoe UI", system-ui, sans-serif', fontBody: '"Avenir Next", "Segoe UI", system-ui, sans-serif', button: { size: "lg", weight: 700, uppercase: false, hover: "zoom" } },
      standardPages({ postHeader: { layout: "dark", titleSize: "large" }, home: [
        mk("hero", { title: "I design brands and digital products", titleLevel: 1, subtitle: "Independent designer. Currently booking projects for next quarter.", primaryLabel: "See my work", primaryUrl: "#work", secondaryLabel: "Get in touch", secondaryUrl: "mailto:hello@example.com", align: "left", height: "large", reveal: "up", visual: "orbs" }),
        mk("split", { anchor: "work", eyebrow: "Selected work", title: "Harbour Coffee", text: "A full brand identity and website for a neighbourhood roaster. Strategy, naming, packaging and a bold, warm visual language.", buttonLabel: "View the case study", buttonUrl: "/harbour-coffee/", imageSide: "left", reveal: "fade" }),
        mk("split", { eyebrow: "Selected work", title: "Northwind Health", text: "A calm, accessible product design system for a health-tech start-up, from first sketch to shipped app.", buttonLabel: "View the case study", buttonUrl: "/northwind/", imageSide: "right", reveal: "fade" }),
        mk("services-list", { title: "How I can help" }),
        mk("stats", { items: [{ value: "12", label: "Years of experience" }, { value: "80+", label: "Projects shipped" }, { value: "4", label: "Industry awards" }], background: "surface" }),
        mk("testimonials", { title: "Kind words" }),
        mk("cta", { title: "Have a project in mind?", text: "I'd love to hear about it.", buttonLabel: "Say hello", buttonUrl: "mailto:hello@example.com", background: "brand" }),
      ] }), { subscribeLabel: "Updates", showSearch: false }),
  },
  {
    id: "membership", name: "Membership publication", description: "Built to grow paid subscribers: tiers linked to Ghost, a comparison table, proof and FAQs.", tags: ["Membership", "Paid"],
    build: (n, s) => theme(n, s, { brand: "#7c3aed", bg: "#ffffff", text: "#18181b", muted: "#666670", surface: "#faf5ff", radius: 10, shadow: "soft", spacing: "compact", darkMode: "toggle", button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ postHeader: { layout: "tinted", dek: true, byline: "avatar" }, home: [
        mk("hero-proof", { eyebrow: "Independent. Reader-funded.", title: "Journalism that works for its readers", titleLevel: 1, subtitle: "Join thousands of members who make this publication possible.", primaryLabel: "Become a member", proofText: "Join 8,900 members", rating: 5, background: "surface" }),
        mk("stats", { items: [{ value: "8,900", label: "Members" }, { value: "350+", label: "Members-only posts" }, { value: "No ads", label: "Ever" }] }),
        mk("post-feed", { title: "Free to read", columns: 3, pagination: "none" }),
        mk("pricing", { title: "Choose your membership", plans: [
          { name: "Free", price: "$0", period: "", features: ["Weekly newsletter", "Public posts"], buttonLabel: "Sign up", tierSlug: "free", url: "", badge: "" },
          { name: "Supporter", price: "$6", period: "/month", features: ["All members-only posts", "Comments", "Archive access"], buttonLabel: "Support us", tierSlug: "", url: "", badge: "Most popular" },
          { name: "Patron", price: "$20", period: "/month", features: ["Everything in Supporter", "Monthly live Q&A", "Your name on our supporters page"], buttonLabel: "Become a patron", tierSlug: "", url: "", badge: "" }] }),
        mk("comparison", { background: "surface" }),
        mk("testimonials", { title: "Members say" }),
        mk("faq-split", { title: "Good questions", buttonUrl: "/about/", items: [{ q: "Can I cancel any time?", a: "Yes. Cancel in one click from your account page." }, { q: "Where does the money go?", a: "Directly to the writers and editors who make this publication." }, { q: "Do you offer gift memberships?", a: "Yes, from the membership page." }] }),
        mk("newsletter", { title: "Not ready yet? Start with the free newsletter", frame: "contained", background: "gradient" }),
      ] })),
  },
  {
    id: "social-club", name: "Social club", description: "A warm home for a club or society: what's on next, a month-by-month events calendar with RSVP, member stories and how to join.", tags: ["Club", "Events", "Community"],
    build: (n, s) => {
      const events = [
        "2026-12-04 | Winter quiz night | /events/",
        "2026-12-12 | Holiday supper | /events/",
        "2026-12-19 | Carol walk | /events/",
        "2027-01-09 | New year brunch | /events/",
        "2027-01-21 | Book club: first meeting | /events/",
        "2027-01-30 | Board games afternoon | /events/",
        "2027-02-13 | Valentine's ceilidh | /events/",
        "2027-02-25 | Annual general meeting | /events/",
      ];
      const list = [
        { date: "2026-12-04", time: "7:30 pm", title: "Winter quiz night", place: "The Club Room", url: "", tag: "Social" },
        { date: "2026-12-12", time: "7:00 pm", title: "Holiday supper", place: "The Club Room", url: "", tag: "Dinner" },
        { date: "2026-12-19", time: "4:00 pm", title: "Carol walk", place: "Meet at the market cross", url: "", tag: "Outdoors" },
        { date: "2027-01-09", time: "11:00 am", title: "New year brunch", place: "The Corner Café", url: "", tag: "Social" },
        { date: "2027-01-21", time: "7:30 pm", title: "Book club: first meeting", place: "The Club Room", url: "", tag: "Book club" },
        { date: "2027-01-30", time: "2:00 pm", title: "Board games afternoon", place: "The Club Room", url: "", tag: "Games" },
        { date: "2027-02-13", time: "7:30 pm", title: "Valentine's ceilidh", place: "St Mary's Hall", url: "", tag: "Dance" },
        { date: "2027-02-25", time: "7:00 pm", title: "Annual general meeting", place: "The Club Room", url: "", tag: "Members" },
      ];
      const cal = (year: number, month: number, extra: Record<string, unknown> = {}) => mk("calendar-month", { year, month, weekStart: "monday", events, ...extra });
      const t = theme(n, s, { brand: "#1f5f4f", bg: "#fffdf8", text: "#1c1917", muted: "#5f5a54", surface: "#f5efe4", radius: 12, shadow: "soft", spacing: "relaxed", darkMode: "toggle", fontHeading: SERIF, fontBody: SANS, button: { size: "md", weight: 600, uppercase: false, hover: "lift" } },
        standardPages({ postHeader: { layout: "framed", align: "center" }, home: [
          mk("hero", { eyebrow: "Est. 1987 · Everyone welcome", title: "Good company, every week", titleLevel: 1, subtitle: "We're a friendly social club for quiz nights, suppers, walks, books and board games. Come along to anything; you'll leave with new friends.", primaryLabel: "See what's on", primaryUrl: "/events/", primaryIcon: "calendar", secondaryLabel: "Become a member", secondaryUrl: "#/portal/signup", height: "medium", background: "surface", reveal: "up", visual: "orbs" }),
          mk("event-spotlight", { eyebrow: "Next up", title: "Winter quiz night", date: "2026-12-04", time: "7:30 pm", place: "The Club Room, 12 High Street", text: "Teams of up to six, a cheese board at half time and a prize for the best team name. Bring friends or join a table on the night.", buttonLabel: "Reserve a table", buttonUrl: "/events/#rsvp", buttonIcon: "ticket" }),
          mk("event-list", { title: "Coming up", items: list.slice(0, 4) }),
          mk("announcements", { title: "Club news", items: [
            { date: "2026-11-10", title: "Winter programme is out", text: "Quiz, supper, carols and a brand-new book club. See the full calendar.", level: "new", url: "/events/" },
            { date: "2026-10-28", title: "Subs due in January", text: "Renew at the AGM or online from your account page.", level: "info", url: "" }], background: "surface" }),
          mk("member-spotlight", { title: "Why people join", items: [
            { photo: "", name: "Margaret O.", role: "Member since 1994", quote: "I came for one quiz night thirty years ago and never left.", link: "" },
            { photo: "", name: "Dev P.", role: "New member", quote: "Moved to town knowing nobody. Now I know everybody.", link: "" },
            { photo: "", name: "Ellie R.", role: "Events committee", quote: "Every week there's something on, and always a friendly face at the door.", link: "" }] }),
          mk("pricing", { title: "Membership", plans: [
            { name: "Guest", price: "Free", period: "", features: ["Come to open events", "Monthly newsletter"], buttonLabel: "Get the newsletter", tierSlug: "free", url: "", badge: "" },
            { name: "Member", price: "$40", period: "/year", features: ["Member prices on every event", "Vote at the AGM", "Members' book and games library"], buttonLabel: "Join the club", tierSlug: "", url: "#/portal/signup", badge: "Most popular" },
            { name: "Household", price: "$60", period: "/year", features: ["Everything in Member", "Up to four people at one address"], buttonLabel: "Join as a household", tierSlug: "", url: "#/portal/signup", badge: "" }], background: "surface" }),
          mk("volunteer-roles", { title: "Lend a hand", items: [
            { title: "Event helper", commitment: "2 hours / month", text: "Set up, welcome people at the door, tidy away.", url: "" },
            { title: "Quizmaster", commitment: "One evening / quarter", text: "Write and host a quiz night. Questions supplied if you'd like.", url: "" }] }),
          mk("faq-split", { title: "New here?", buttonUrl: "/events/", buttonLabel: "See the calendar", items: [
            { q: "Do I need to be a member to come along?", a: "No. Most events are open to everyone; members get a discount and first pick of tickets." },
            { q: "I'm new and don't know anyone. Is that OK?", a: "That's how most of us started. Say hello at the door and we'll introduce you around." },
            { q: "Is the Club Room accessible?", a: "Yes: step-free entry, an accessible toilet and a hearing loop." }] }),
          mk("cta", { title: "Never miss an event", text: "One friendly email a month with everything that's on.", buttonLabel: "Sign up", buttonUrl: "#/portal/signup", background: "brand" }),
        ] }), { subscribeLabel: "Join", layout: "left" }, { layout: "columns" });
      const ev = [
        mk("hero", { eyebrow: "What's on", title: "Events calendar", titleLevel: 1, subtitle: "Everything happening at the club over the next three months. Members get first pick of tickets.", primaryLabel: "RSVP to an event", primaryUrl: "#rsvp", primaryIcon: "ticket", height: "small", background: "surface" }),
        mk("post-content", { showShare: false, progressBar: false }),
        cal(2026, 12), cal(2027, 1), cal(2027, 2),
        mk("event-list", { title: "All upcoming events", items: list, background: "surface" }),
        mk("venue", { title: "Where we meet", name: "The Club Room", address: "12 High Street\nSpringfield", notes: ["Doors open 30 minutes before each event", "Step-free entry and hearing loop", "Bus 12 stops outside"] }),
        mk("rsvp", { anchor: "rsvp", title: "RSVP", text: "Tell us which event you're coming to so we can plan seats and food.", fields: [
          { label: "Name", type: "text", required: true, placeholder: "", options: [] },
          { label: "Email", type: "email", required: true, placeholder: "you@example.com", options: [] },
          { label: "Event", type: "select", required: true, placeholder: "", options: list.map((e) => e.title) },
          { label: "Guests", type: "select", required: false, placeholder: "", options: ["Just me", "2", "3", "4+"] },
          { label: "Dietary needs", type: "text", required: false, placeholder: "", options: [] }], background: "surface" }),
      ];
      return Theme.parse({ ...t, pages: { ...t.pages, "custom-events": ev }, customTemplates: { events: { name: "Events", brand: "" } } });
    },
  },
  {
    id: "podcast", name: "Podcast", description: "A show home with the latest episode, episode list, where to listen, the hosts and listener mail. Show notes are ordinary posts.", tags: ["Podcast", "Audio", "Media"],
    build: (n, s) => theme(n, s, { brand: "#a78bfa", bg: "#0f0f1a", text: "#f5f5f7", muted: "#a5a5b8", surface: "#1a1a2b", radius: 14, shadow: "strong", spacing: "compact", darkMode: "off", fontHeading: '"Avenir Next", "Segoe UI", system-ui, sans-serif', fontBody: '"Avenir Next", "Segoe UI", system-ui, sans-serif', button: { size: "lg", weight: 700, uppercase: false, hover: "lift" } },
      standardPages({ postHeader: { layout: "split", dek: true, byline: "avatar" }, posts: [mk("archive-header", { title: "Show notes" }), mk("post-feed", { title: "", columns: 2 })], feed: { columns: 2 }, home: [
        mk("hero", { eyebrow: "A new episode every Tuesday", title: "Conversations with people who make things", titleLevel: 1, subtitle: "Interviews, stories and the occasional argument about tools. Listen on your commute, or read the notes.", primaryLabel: "Latest episode", primaryUrl: "#latest", primaryIcon: "play", secondaryLabel: "How to listen", secondaryUrl: "#listen", height: "medium", background: "glow", visual: "orbs" }),
        mk("audio-player", { anchor: "latest", title: "Latest episode", caption: "Episode 42: The slow web, with Priya N.", transcriptUrl: "/blog/", width: "narrow" }),
        mk("podcast-episodes", { title: "Recent episodes", items: [
          { title: "42. The slow web", date: "2027-02-16", duration: "46 min", text: "Why some of the best writing online is moving back to personal sites.", src: "", notesUrl: "/blog/" },
          { title: "41. Making a living from a newsletter", date: "2027-02-09", duration: "38 min", text: "Real numbers from three writers, including the bad months.", src: "", notesUrl: "/blog/" },
          { title: "40. Designing for the ear", date: "2027-02-02", duration: "31 min", text: "What audio producers know that web designers forgot.", src: "", notesUrl: "/blog/" },
          { title: "39. Ten years of weekly", date: "2027-01-26", duration: "52 min", text: "A look back at a decade of shipping every single week.", src: "", notesUrl: "/blog/" }] }),
        mk("join-channels", { anchor: "listen", title: "Listen anywhere", background: "surface", items: [
          { name: "Apple Podcasts", text: "Subscribe and never miss an episode.", url: "", label: "Listen" },
          { name: "Spotify", text: "Follow the show on Spotify.", url: "", label: "Follow" },
          { name: "RSS", text: "Use any podcast app you like.", url: "/rss/", label: "Copy feed" }] }),
        mk("team", { eyebrow: "Your hosts", title: "Meet the voices", items: [
          { name: "Alex Rivera", role: "Host", photo: "", bio: "Writer and former radio producer.", x: "", linkedin: "", website: "", email: "" },
          { name: "Sam Lee", role: "Co-host & editor", photo: "", bio: "Designer who edits far too many cough noises.", x: "", linkedin: "", website: "", email: "" }] }),
        mk("testimonials", { title: "Listener mail", items: [
          { quote: "The only show I save for a long walk.", name: "Jo M.", role: "Listener", avatar: "", stars: 5 },
          { quote: "Warm, funny and I always learn something.", name: "Kai T.", role: "Listener", avatar: "", stars: 5 }] }),
        mk("newsletter", { title: "Get the show notes by email", text: "Links, quotes and a short summary after every episode.", background: "surface" }),
      ] }), { subscribeLabel: "Follow", showSearch: false }),
  },
  {
    id: "restaurant", name: "Café & restaurant", description: "A welcoming home for a café, restaurant or bakery: menu, opening hours, bookings, reviews and where to find you.", tags: ["Restaurant", "Café", "Local business"],
    build: (n, s) => {
      const menu = [
        { group: "Breakfast", name: "Sourdough & eggs", text: "Poached eggs, greens, chilli butter", price: "$11" },
        { group: "Breakfast", name: "Granola bowl", text: "Greek yoghurt, roast fruit, honey", price: "$9" },
        { group: "Lunch", name: "Soup of the day", text: "With warm bread", price: "$8" },
        { group: "Lunch", name: "Halloumi flatbread", text: "Roast peppers, rocket, harissa", price: "$13" },
        { group: "Cake", name: "Lemon drizzle", text: "Baked daily", price: "$4.5" },
        { group: "Cake", name: "Cardamom bun", text: "Still warm until noon", price: "$4" },
        { group: "Coffee", name: "Flat white", text: "Double shot, silky milk", price: "$4.5" },
        { group: "Coffee", name: "Filter", text: "Rotating single origin", price: "$3.5" },
      ];
      const hours = ["Closed", "8:00 – 16:00", "8:00 – 16:00", "8:00 – 16:00", "8:00 – 22:00", "8:00 – 22:00", "9:00 – 17:00"];
      const t = theme(n, s, { brand: "#b45309", bg: "#fffaf2", text: "#2a1d12", muted: "#6b5a4a", surface: "#f6ecdc", radius: 10, shadow: "soft", spacing: "relaxed", darkMode: "off", fontHeading: SERIF, fontBody: SANS, button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
        standardPages({ postAlign: "center", postHeader: { layout: "framed", dek: true }, home: [
          mk("hero-image", { eyebrow: "Open daily · Bakery & café", title: "Slow food, honest cooking", titleLevel: 1, subtitle: "Breakfast, lunch and cake, made from scratch every morning with ingredients from farms within an hour of the door.", primaryLabel: "Book a table", primaryUrl: "#book", primaryIcon: "calendar", secondaryLabel: "See the menu", secondaryUrl: "/menu/", overlay: "medium", background: "gradient-custom", bgFrom: "#8a3a0e", bgTo: "#3b1606", height: "large" }),
          mk("feature-strip", { items: [{ markIcon: "leaf", text: "Seasonal, local ingredients" }, { markIcon: "heart", text: "Vegan and gluten-free options" }, { markIcon: "smile", text: "Dogs and children welcome" }] }),
          mk("price-list", { title: "From the kitchen", items: menu }),
          mk("quick-facts", { background: "surface", title: "The short version", items: [{ label: "Open since", value: "2014" }, { label: "Bakes", value: "Every morning at 5 am" }, { label: "Seats", value: "42 inside, 16 in the garden" }] }),
          mk("testimonials", { title: "Kind words", items: [
            { quote: "The best flat white and the best lemon drizzle in town.", name: "Hannah R.", role: "Regular", avatar: "", stars: 5 },
            { quote: "Friendly, unhurried and delicious. We go every Saturday.", name: "Marcus D.", role: "Regular", avatar: "", stars: 5 }] }),
          mk("opening-hours", { title: "Opening hours", note: "Kitchen closes 30 minutes before closing.", items: hours }),
          mk("booking", { anchor: "book", title: "Book a table", text: "Parties of six or more, please book. Walk-ins always welcome.", background: "surface" }),
          mk("locations", { title: "Find us", items: [{ name: "The Bakehouse", address: "12 Mill Lane, Springfield", phone: "+1 555 0100", email: "hello@example.com", hours: "Tue–Sun, see above" }] }),
          mk("newsletter", { title: "Seasonal menu news", text: "A short email when the menu changes. No spam, just cake." }),
        ] }), { subscribeLabel: "Book", showSearch: false }, { layout: "columns" });
      const menuPage = [
        mk("hero", { eyebrow: "Made fresh daily", title: "Menu", titleLevel: 1, subtitle: "Ask us about allergens. Most dishes can be made vegan or gluten-free.", height: "small", background: "surface" }),
        mk("post-content", { showShare: false, progressBar: false }),
        mk("price-list", { title: "Everything we serve", items: menu }),
        mk("cta", { title: "Hungry yet?", text: "Walk in, or book ahead for groups.", buttonLabel: "Book a table", buttonUrl: "/#book", background: "brand" }),
      ];
      return Theme.parse({ ...t, pages: { ...t.pages, "custom-menu": menuPage }, customTemplates: { menu: { name: "Menu", brand: "" } } });
    },
  },
  {
    id: "docs", name: "Help centre & docs", description: "A calm documentation or help site: big search, guide index, popular topics, grouped FAQs, a status panel and a changelog.", tags: ["Documentation", "Support", "Knowledge base"],
    build: (n, s) => theme(n, s, { brand: "#2563eb", bg: "#ffffff", text: "#111827", muted: "#4b5563", surface: "#f3f6fb", radius: 8, shadow: "none", spacing: "compact", darkMode: "toggle", fontHeading: SANS, fontBody: SANS, button: { size: "md", weight: 600, uppercase: false, hover: "none" } },
      standardPages({ postHeader: { layout: "minimal", dek: true }, feed: { layout: "list", showImage: false }, sidebar: { side: "right", widgets: [{ type: "toc", title: "On this page" }, { type: "recent", title: "Related guides" }, { type: "subscribe", title: "Product updates", text: "New guides and changes, once a month.", label: "Subscribe" }] }, home: [
        mk("hero-search", { title: "How can we help?", titleLevel: 1, subtitle: "Search the guides, or start with one of the topics below.", background: "surface" }),
        mk("doc-index", { title: "Browse by topic", groups: [
          { title: "Getting started", text: "New here? Begin with these.", links: ["Create your account | /welcome/", "Your first project | /first-project/", "Invite your team | /invite/"] },
          { title: "Guides", text: "Step-by-step help.", links: ["Writing and publishing | /writing/", "Managing members | /members/", "Custom domains | /domains/"] },
          { title: "Account & billing", text: "Plans, invoices and access.", links: ["Change your plan | /plans/", "Download invoices | /invoices/", "Close your account | /close/"] }] }),
        mk("how-to", { title: "Publish your first post in five minutes", intro: "The shortest path from sign-up to a live page.", steps: [
          { title: "Create your account", text: "Use your work email so teammates can find you.", code: "" },
          { title: "Write a draft", text: "Open the editor and press / for blocks.", code: "" },
          { title: "Publish", text: "Choose who can see it, then press Publish.", code: "" }] }),
        mk("faq-groups", { title: "Frequently asked questions" }),
        mk("status", { title: "System status", background: "surface", updated: "", items: [{ name: "Website", state: "operational", note: "" }, { name: "Email delivery", state: "operational", note: "" }, { name: "Search", state: "operational", note: "" }] }),
        mk("changelog", { title: "What's new" }),
        mk("cta", { title: "Still stuck?", text: "Our team answers within one working day.", buttonLabel: "Contact support", buttonUrl: "/contact/", background: "brand" }),
      ] }), { subscribeLabel: "Sign in", showSubscribe: true }),
  },
  {
    id: "dandelion", name: "Literary", description: "A warm serif publication: a dark title band, a raised white sheet holding alternating story entries, dark author cards and a typed newsletter line. Add EB Garamond under Design \u2192 Fonts for the full look.", tags: ["Writing", "Magazine", "Blog"],
    build: (n, s) => {
      const hero = (title: string, subtitle: string) => mk("hero-minimal", { title, subtitle, background: "gradient-custom", bgFrom: "#16264a", bgTo: "#0a1426", align: "center", spaceAbove: 2.5, spaceBelow: 2.5 });
      const t = theme(n, s, { brand: "#86713d", bg: "#f9f8f4", text: "#1c1c1c", muted: "#5d5d5d", surface: "#ffffff", fontHeading: '"EB Garamond", Garamond, Georgia, serif', fontBody: 'system-ui, -apple-system, "Segoe UI", sans-serif', radius: 6, shadow: "soft", spacing: "normal", darkMode: "toggle", titleAlign: "center", button: { size: "md", weight: 600, uppercase: false, hover: "lift", corners: "theme" } },
        standardPages({ postAlign: "center", postHeader: { layout: "cover-center", dek: true, titleSize: "large", coverHeight: "medium" }, feed: { layout: "zigzag", showExcerpt: true, pagination: "infinite" },
          home: [
            hero("Welcome to Dandelion", "A quiet home for essays, poems and stories, written slowly and read the same way."),
            mk("post-feed", { layout: "zigzag", limit: 6, width: "narrow", frame: "paper", overlap: "medium", showTag: true, showAuthor: true, showExcerpt: true, pagination: "infinite" }),
            mk("newsletter", { title: "Join Our Newsletter", text: "Get the latest updates delivered right to your", typed: "inbox\nphone\ndoorstep", width: "narrow" }),
          ] }), { bg: "transparent", overlay: true, lightText: true, border: "none", showSubscribe: false, showSearch: true }, { poweredBy: true });
      const price = mk("pricing-toggle", { title: "", frame: "paper", overlap: "large", startYearly: true, plans: [
        { name: "Free", monthly: "$0", yearly: "$0", features: "Access to subscriber posts\nSupport independent publishing", buttonLabel: "Sign up", url: "#/portal/signup", badge: "" },
        { name: "Premium", monthly: "$9", yearly: "$90", features: "Full access to all private posts\nRegular updates with new content\nSupport independent publishing", buttonLabel: "Sign up", url: "#/portal/signup", badge: "" },
        { name: "Premium Plus", monthly: "$19", yearly: "$190", features: "Everything in Premium\nMembers-only events\nA say in what we write next", buttonLabel: "Sign up", url: "#/portal/signup", badge: "" }] });
      const membership = [hero("Membership", "Unlock full access and see the entire library of subscribers-only content. Choose your plan below."), price];
      const authors = [hero("Authors", ""), mk("authors-grid", { title: "", style: "profile", columns: 2, limit: 12, overlap: "medium" })];
      const post = [mk("post-header", { layout: "cover-center", dek: true, titleSize: "large", coverHeight: "medium", showAuthor: true, width: "full", spaceAbove: 0, spaceBelow: 2.5 }), mk("post-content", { progressBar: true, width: "narrow", frame: "paper", overlap: "medium" }), mk("related-posts", { style: "tiles", limit: 2, relatedBy: "tag" })];
      // The header lies over the top of every page with light text, so every page opens on the same dark band (not only home and post).
      const band = { background: "gradient-custom", bgFrom: "#16264a", bgTo: "#0a1426", spaceAbove: 2.5, spaceBelow: 2.5 };
      const page = [mk("post-header", { layout: "cover-center", titleSize: "large", coverHeight: "medium", showTags: false, showAuthor: false, width: "full", spaceAbove: 0, spaceBelow: 2.5 }), mk("post-content", { showShare: false, progressBar: false, width: "narrow", frame: "paper", overlap: "medium" })];
      const feedOf = (title: string) => mk("post-feed", { title, layout: "zigzag", showExcerpt: true, pagination: "infinite", width: "narrow", frame: "paper", overlap: "medium" });
      const posts = [hero("All posts", ""), feedOf("")];
      const tag = [mk("archive-header", band), feedOf("")];
      const author = [mk("archive-header", band), feedOf("")];
      const error = [mk("not-found", band)];
      return Theme.parse({ ...t, pages: { ...t.pages, post, page, posts, tag, author, error, "custom-membership": membership, "custom-authors": authors }, customTemplates: { membership: { name: "Membership", brand: "" }, authors: { name: "Authors", brand: "" } } });
    },
  },
  {
    id: "nonprofit", name: "Nonprofit & cause", description: "A charity or campaign home: a clear mission, impact numbers, stories from the field, ways to volunteer and a donation block that is easy to find.", tags: ["Nonprofit", "Charity", "Campaign"],
    build: (n, s) => theme(n, s, { brand: "#0f766e", bg: "#ffffff", text: "#12302d", muted: "#4a625f", surface: "#eef7f5", radius: 10, shadow: "soft", spacing: "relaxed", darkMode: "off", fontHeading: SERIF, fontBody: SANS, button: { size: "lg", weight: 600, uppercase: false, hover: "lift" } },
      standardPages({ postAlign: "center", postHeader: { layout: "framed", dek: true }, home: [
        mk("hero-image", { eyebrow: "Registered charity", title: "Clean water for every village", titleLevel: 1, subtitle: "We build and maintain wells and filters with the communities who use them. Every gift goes straight into the ground.", primaryLabel: "Donate now", primaryUrl: "#give", primaryIcon: "heart", secondaryLabel: "Our story", secondaryUrl: "/about/", overlay: "medium", background: "gradient" }),
        mk("count-up", { title: "What your support has done", items: [{ value: 214, decimals: 0, prefix: "", suffix: "", label: "Wells built" }, { value: 86000, decimals: 0, prefix: "", suffix: "+", label: "People with clean water" }, { value: 96, decimals: 0, prefix: "", suffix: "%", label: "Of each gift reaches projects" }] }),
        mk("features", { eyebrow: "What we do", title: "Three ways we make a difference", subtitle: "Small, local and built to last.", columns: 3, items: [{ markIcon: "droplet", icon: "", title: "Build wells", text: "Drilled with local crews and owned by the village committee." }, { markIcon: "wrench", icon: "", title: "Keep them running", text: "Trained caretakers and spare parts, so a well works for decades." }, { markIcon: "graduation-cap", icon: "", title: "Teach hygiene", text: "Schools and clinics learn why clean water changes health." }] }),
        mk("post-feed", { title: "Stories from the field", limit: 3, showExcerpt: true }),
        mk("donation", { anchor: "give", background: "surface", style: "bold", suggested: 2, note: "Receipts provided. Secure checkout.", goalTarget: 50000, goalRaised: 31200, goalSupporters: 412, title: "Give clean water", text: "A one-off gift or a monthly pledge both help. You will get a receipt for your records.", amounts: [{ label: "$10", url: "" }, { label: "$25", url: "" }, { label: "$60", url: "" }, { label: "$120", url: "" }], otherLabel: "Another amount" }),
        mk("volunteer-roles", { title: "Lend a hand", items: [{ title: "Local fundraiser", commitment: "A few hours, any time", text: "Run a bake sale, a quiz night or a sponsored walk.", url: "/volunteer/" }, { title: "Translator", commitment: "2 hours / month", text: "Help us share field reports in more languages.", url: "/volunteer/" }, { title: "Photographer", commitment: "On request", text: "Tell the story of a project on your next trip.", url: "/volunteer/" }] }),
        mk("testimonials", { title: "From the people we work with", items: [{ quote: "My daughters no longer walk four hours for water. They go to school instead.", name: "Amina K.", role: "Village committee", avatar: "", stars: 0 }, { quote: "Every update shows exactly where my money went. I trust them completely.", name: "David P.", role: "Monthly supporter", avatar: "", stars: 0 }] }),
        mk("newsletter", { title: "Follow the work", text: "One short email a month: what we built, what it cost and what is next." }),
      ] }), { subscribeLabel: "Donate", subscribeUrl: "/#give", showSearch: false }, { layout: "columns" }),
  },
  {
    id: "event", name: "Event & conference", description: "A one-event site: countdown, speakers, a day-by-day programme, venue and directions, ticket tiers and an FAQ.", tags: ["Event", "Conference", "Tickets"],
    build: (n, s) => theme(n, s, { brand: "#4338ca", bg: "#fafaff", text: "#14142b", muted: "#52526e", surface: "#ecebfb", radius: 12, shadow: "soft", spacing: "relaxed", darkMode: "toggle", fontHeading: SANS, fontBody: SANS, button: { size: "lg", weight: 700, uppercase: false, hover: "lift" } },
      standardPages({ postHeader: { layout: "minimal", dek: true }, home: [
        mk("hero-image", { eyebrow: "12–13 March 2027 · Lisbon", title: "Northlight Conference", titleLevel: 1, subtitle: "Two days of talks and workshops on building calm, useful things for the web.", primaryLabel: "Get tickets", primaryUrl: "#tickets", primaryIcon: "ticket", secondaryLabel: "See the programme", secondaryUrl: "#programme", overlay: "strong", background: "gradient" }),
        mk("countdown", { title: "Doors open in", date: "2027-03-12", time: "09:00", doneText: "We're live!", buttonLabel: "Get tickets", buttonUrl: "#tickets" }),
        mk("speakers", { title: "Speakers", items: [{ photo: "", name: "Alex Rivera", role: "Editor", talk: "Writing in public", link: "" }, { photo: "", name: "Sam Lee", role: "Designer", talk: "Calm interfaces", link: "" }, { photo: "", name: "Priya Nair", role: "Founder", talk: "Small teams, big ideas", link: "" }, { photo: "", name: "Jonas Weber", role: "Engineer", talk: "Fast by default", link: "" }] }),
        mk("schedule", { anchor: "programme", background: "surface", title: "Programme", items: [{ day: "Friday 12 March", time: "09:00", title: "Doors and coffee", speaker: "", room: "Foyer" }, { day: "Friday 12 March", time: "10:00", title: "Opening keynote", speaker: "Alex Rivera", room: "Main hall" }, { day: "Friday 12 March", time: "14:00", title: "Workshops", speaker: "", room: "Rooms 1–3" }, { day: "Saturday 13 March", time: "10:00", title: "Calm interfaces", speaker: "Sam Lee", room: "Main hall" }, { day: "Saturday 13 March", time: "15:00", title: "Closing panel", speaker: "All speakers", room: "Main hall" }] }),
        mk("venue", { title: "Venue", name: "The Old Customs House", address: "Rua do Alfândega 12\n1100-001 Lisbon", directionsLabel: "Get directions", directionsUrl: "/venue/", notes: ["Step-free access throughout", "Five minutes from Cais do Sodré station", "Lunch and coffee included"] }),
        mk("ticket-tiers", { anchor: "tickets", background: "surface", title: "Tickets", items: [{ name: "Standard", price: "€149", text: "Both days of talks.", perks: ["All sessions", "Lunch and coffee"], buttonLabel: "Get tickets", url: "", highlight: false, soldOut: false }, { name: "Supporter", price: "€249", text: "Help keep ticket prices low for students.", perks: ["All sessions", "Lunch and coffee", "Workshop priority", "Name on the wall"], buttonLabel: "Get tickets", url: "", highlight: true, soldOut: false }, { name: "Student", price: "€49", text: "Show a valid student card at the door.", perks: ["All sessions", "Lunch and coffee"], buttonLabel: "Get tickets", url: "", highlight: false, soldOut: false }] }),
        mk("faq", { title: "Good to know", openFirst: true, items: [{ q: "Will the talks be recorded?", a: "Yes. Recordings and slides go to every ticket holder within two weeks." }, { q: "Is there a student discount?", a: "Student tickets are €49. Show a valid student card at the door." }, { q: "Can I get a refund?", a: "Full refunds up to 30 days before the event. After that you can transfer your ticket to a colleague." }, { q: "Is the venue accessible?", a: "Yes, step-free throughout, with a quiet room and an induction loop in the main hall." }, { q: "Where should I stay?", a: "Several hotels near Cais do Sodré offer a conference rate. Ask us for the code." }] }),
        mk("newsletter", { title: "Event updates", text: "Speaker announcements and the final schedule, nothing else." }),
      ] }), { subscribeLabel: "Tickets", subscribeUrl: "/#tickets", showSearch: false }, { layout: "columns" }),
  },
  {
    id: "photography", name: "Photography journal", description: "A quiet, image-first journal for a photographer: big statement, photo essays as a grid, a contact sheet of favourites and a commissions form.", tags: ["Photography", "Portfolio", "Journal"],
    build: (n, s) => theme(n, s, { brand: "#b91c1c", bg: "#fafaf9", text: "#171717", muted: "#57534e", surface: "#f0efed", radius: 2, shadow: "none", spacing: "relaxed", darkMode: "toggle", fontHeading: SERIF, fontBody: SANS, button: { size: "md", weight: 600, uppercase: true, hover: "none" } },
      standardPages({ postAlign: "center", postHeader: { layout: "cover-center", dek: true, titleSize: "large", coverHeight: "medium" }, feed: { layout: "grid", showExcerpt: false }, home: [
        mk("statement", { eyebrow: "Photographer · Lisbon", text: "I look for *quiet light* and the people who walk through it. This is where the long projects live.", size: "xl", linkLabel: "About me", linkUrl: "/about/" }),
        mk("post-feed", { title: "Photo essays", limit: 6, layout: "grid", showExcerpt: false }),
        mk("contact-sheet", { title: "From the archive", film: "TRI-X 400", columns: 4 }),
        mk("contact", { title: "Commissions & prints", text: "Tell me about the job, the place and the date. I reply within two working days." }),
        mk("newsletter", { title: "New work, occasionally", text: "A short note when a new essay goes up. No schedule, no spam." }),
      ] }), { showSearch: false }, { poweredBy: true }),
  },
];

export const templateInfos = (): TemplateInfo[] => TEMPLATES.map(({ id, name, description, tags }) => ({ id, name, description, tags }));
export function createFromTemplate(id: string, name: string, slug: string): Theme {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`Unknown template "${id}"`);
  return t.build(name, slug);
}
