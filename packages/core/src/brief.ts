import { z } from "zod";

/**
 * The theme brief (FR-AI-06): what an AI caller learns by interviewing the person before it builds a new design.
 * It lives on the theme, so later AI edits stay consistent with it and a person can read and edit it by hand.
 */
export const BRIEF_AREAS = ["purpose", "content", "voice", "look", "realContent", "constraints"] as const;
export type BriefArea = (typeof BRIEF_AREAS)[number];
/** The areas that must be filled before a brief counts as ready (constraints are optional). */
export const REQUIRED_AREAS: readonly BriefArea[] = ["purpose", "content", "voice", "look", "realContent"];
export const AREA_HELP: Record<BriefArea, string> = {
  purpose: "What the site is for, who reads it, and what a visitor should do (subscribe, buy, read, contact).",
  content: "The kind of site (blog, publication, portfolio, docs, shop, community, event, newsletter) and which pages exist.",
  voice: "A few adjectives for the tone, plus an example site or text the person likes.",
  look: "References they like and dislike, brand colour or logo, light or dark, airy or dense, serif, sans or technical type.",
  realContent: "The real site name, tagline, about text, menu items, sample topics and contact details. Never invented.",
  constraints: "Languages and RTL, accessibility needs, things to avoid.",
};
export const DEFAULT_BRIEF_THRESHOLD = 0.8;

export const BriefAreaValue = z.object({
  value: z.string().trim().min(1).max(3000),
  /** The caller's own confidence that it understood this area, 0 to 1. */
  confidence: z.number().min(0).max(1),
  /** asked: the person said it. looked-up: read from the connected site, a link or a file. assumed: the caller guessed. */
  source: z.enum(["asked", "looked-up", "assumed"]).default("asked"),
});
export type BriefAreaValue = z.infer<typeof BriefAreaValue>;

export const ThemeBrief = z.object({
  /** interviewing: still asking, nothing may be built. approved: the person agreed to the summary (or chose to skip the questions). */
  status: z.enum(["interviewing", "approved"]).default("interviewing"),
  /** The person chose "skip questions": the caller built from assumptions, which are listed below. */
  skipped: z.boolean().default(false),
  /** Overall self-reported confidence, 0 to 1. */
  confidence: z.number().min(0).max(1).default(0),
  areas: z.object(Object.fromEntries(BRIEF_AREAS.map((a) => [a, BriefAreaValue.optional()])) as Record<BriefArea, z.ZodOptional<typeof BriefAreaValue>>).default({}),
  /** The proposed direction shown for approval: palette, fonts, page list, section plan. */
  direction: z.string().max(4000).default(""),
  /** What was guessed. Reported to the person with the finished theme. */
  assumptions: z.array(z.string().trim().min(1).max(500)).max(40).default([]),
});
export type ThemeBrief = z.infer<typeof ThemeBrief>;

export const emptyBrief = (): ThemeBrief => ThemeBrief.parse({});

/** Merge a partial update into a brief (areas are replaced one by one, never wiped). */
export function mergeBrief(cur: ThemeBrief, patch: { confidence?: number; areas?: Partial<Record<BriefArea, z.input<typeof BriefAreaValue>>>; direction?: string; assumptions?: string[] }): ThemeBrief {
  const areas = { ...cur.areas } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch.areas ?? {})) if (v) areas[k] = v;
  return ThemeBrief.parse({ ...cur, areas, confidence: patch.confidence ?? cur.confidence, direction: patch.direction ?? cur.direction, assumptions: patch.assumptions ?? cur.assumptions });
}

/** What is still missing before the brief is ready, as short sentences an AI caller can turn into questions. Empty = ready. */
export function briefMissing(b: ThemeBrief | undefined, threshold = DEFAULT_BRIEF_THRESHOLD): { area?: BriefArea; need: string }[] {
  const brief = b ?? emptyBrief(); const out: { area?: BriefArea; need: string }[] = [];
  for (const a of REQUIRED_AREAS) {
    const v = brief.areas[a];
    if (!v) out.push({ area: a, need: `Not asked yet. ${AREA_HELP[a]}` });
    else if (v.confidence < threshold) out.push({ area: a, need: `Confidence ${v.confidence} is below ${threshold}. Ask a follow-up. ${AREA_HELP[a]}` });
  }
  if (brief.confidence < threshold) out.push({ need: `Overall confidence ${brief.confidence} is below ${threshold}. Ask what you are unsure about, then update it.` });
  return out;
}

/** Why edits are refused right now, or null when they are allowed. A theme with no brief (made by hand) is never gated. */
export function briefBlocks(b: ThemeBrief | undefined): string | null {
  if (!b || b.status === "approved") return null;
  return "This theme has no approved brief yet, so nothing is built. Interview the person in small batches of 2 to 4 questions (skip what you can look up), record the answers with update_theme_brief, show the summary and direction, and approve with approve: true once they agree. If they say to skip the questions, call update_theme_brief with skipQuestions: true. get_theme_brief lists what is missing.";
}

/** What a skip records: each missing required area is listed as an assumption, so the result can flag it. */
export function skipBrief(cur: ThemeBrief, extra: string[] = []): ThemeBrief {
  const missing = REQUIRED_AREAS.filter((a) => !cur.areas[a]);
  const lines = [...extra, ...missing.map((a) => `No answer for ${a}: the assistant chose.`), ...REQUIRED_AREAS.filter((a) => cur.areas[a] && cur.areas[a]!.confidence < DEFAULT_BRIEF_THRESHOLD).map((a) => `${a} is a low-confidence guess.`)];
  return ThemeBrief.parse({ ...cur, status: "approved", skipped: true, assumptions: [...new Set([...cur.assumptions, ...lines])].slice(0, 40) });
}
