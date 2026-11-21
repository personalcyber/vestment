/** One place for how a setting is named and explained in the right-hand panel, so every section reads the same way. */

/** Whole-key names where the generated words would be unclear or wrong. */
const LABELS: Record<string, string> = {
  bg: "Background", background: "Background", useSiteImage: "Use the publication image", valign: "Vertical align", colAlign: "Column align",
  minHeight: "Minimum height", phoneText: "Phone text size", hideOn: "Hide on", anchor: "Anchor (link target)", spaceAbove: "Space above (em)", spaceBelow: "Space below (em)",
  phoneSpaceAbove: "Space above on phones (em)", phoneSpaceBelow: "Space below on phones (em)", reveal: "Appear on scroll", headAlign: "Title alignment",
  announcementDismiss: "Visitors can close it", announcementUrl: "Announcement link", announcementTone: "Announcement colour", dek: "Show excerpt under title", tagline: "Show site description", toc: "Table of contents", tocPhone: "Table of contents on phones",
  includeSub: "Include smaller (H3) headings", minHeadings: "Fewest headings to show", rss: "RSS link", embed: "Embed on the page", sticky: "Stay in view while scrolling",
  grid: "Show grid", zebra: "Striped rows", tilt: "Tilt cards", tape: "Tape on photos", glow: "Glow colour", single: "One open at a time", openFirst: "First one open",
  dots: "Dots", arrows: "Arrows", numbers: "Frame numbers", numbered: "Number the items", baseDivider: "Line above copyright", dismiss: "Close button",
  followToday: "Start on today's month", lightText: "Light text", hidePast: "Hide past events", launched: "Show a second button", askName: "Ask for a name",
  featuredOnly: "Featured posts only", showExcerpt: "Show excerpt", showTag: "Show tag", showAuthor: "Show author", showDate: "Show date", showImage: "Show image",
  useSiteCalendar: "Use the shared calendar", googleCalendar: "Google Calendar link", googleLimit: "Calendar events to show", addButton: "Show an “Add to Google Calendar” button", addLabel: "Add-to-calendar button text", eventCount: "Events to show",
  poweredBy: "“Powered by” credit", backToTop: "Back-to-top link", copyLink: "Copy-link button", marker: "Marker", overlay: "Dark overlay on the image", codeWrap: "Wrap long code lines",
  codeLineNumbers: "Code line numbers", lightbox: "Open pictures larger on click", captions: "Show captions", grayscale: "Black and white until hovered", barcode: "Show a barcode",
  progressBar: "Reading progress bar", emptyText: "Message when empty", divider: "Divider line", spin: "Spinning record", pauseButton: "Pause button", loop: "Loop",
  eyebrow: "Small line above title", eyebrowLevel: "Small line heading level", titleLevel: "Title heading level", titleSize: "Title size", imageAlt: "Image description (alt text)",
  alt: "Image description (alt text)", cta: "Button", ctaLabel: "Button label", ctaUrl: "Button link", ctaText: "Button text", ctaTitle: "Button title", ctaNote: "Note under button",
};

/** Words inside a key that read better spelled out. */
const WORDS: Record<string, string> = { url: "link", cta: "button", alt: "image description", pos: "position", img: "image", id: "ID", rss: "RSS", faq: "FAQ", seo: "SEO", h3: "H3", html: "HTML" };

export function fieldLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  if (key === "url") return "URL";
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(" ").map((w) => WORDS[w.toLowerCase()] ?? w.toLowerCase());
  const s = words.join(" ").replace(/\bicon position\b/, "icon position");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A line under a control where the zod schema has no `.describe()` yet, so nobody is left guessing. */
const HINTS: Record<string, string> = {
  sticky: "Keeps it on screen as the visitor scrolls (large screens).",
  featuredOnly: "Only posts marked Featured in Ghost.",
  showExcerpt: "A short summary of each post.",
  useSiteCalendar: "Adds events from the Google Calendar set in Design → Events calendar.",
  zebra: "Alternate row shading.",
  tilt: "A slight rotation on each card.",
  tape: "A strip of tape on each photo's corner.",
  numbered: "Show 1, 2, 3 beside each item.",
  openFirst: "The first item starts expanded.",
  single: "Opening one closes the others.",
  arrows: "Previous and next buttons.",
  dots: "A dot for each slide.",
  open: "Starts expanded; visitors can collapse it.",
  hidePast: "Events already over are hidden automatically.",
  launched: "Adds another button for visitors who have already launched.",
  overlay: "Darkens the picture so the text stays readable.",
  lightText: "White text, for dark backgrounds or pictures.",
  barcode: "A decorative barcode on the ticket.",
  progressBar: "A thin bar at the top that fills as you read.",
  lightbox: "Clicking a picture opens it full size.",
  grayscale: "Pictures are black and white until pointed at.",
  captions: "Show each picture's caption.",
  codeWrap: "Long lines wrap instead of scrolling sideways.",
  codeLineNumbers: "Numbers down the side of code blocks.",
  divider: "A thin line.",
  emptyText: "Shown when there is nothing to list yet.",
  embed: "Plays the video on the page instead of linking out.",
  askName: "Adds a name box beside the email address.",
  menuUppercase: "Menu links in CAPITAL LETTERS.",
  poweredBy: "A small “Powered by Ghost” credit in the footer.",
  tagIcon: "A small tag symbol before each tag name.",
  breadcrumbs: "A “Back to home” link above the title.",
  toc: "A list of the post's headings that jumps to each one.",
  authorWebsite: "Shows the author's website link from their Ghost profile.",
  rounded: "Rounded corners on the picture.",
  shadow: "A soft shadow behind the picture.",
  email: "Adds an email button next to the share buttons.",
  startYearly: "Opens with the yearly prices showing.",
  followToday: "Opens on the visitor's current month and highlights today.",
};
export const fieldHint = (key: string, description?: string): string | undefined => description ?? HINTS[key];
