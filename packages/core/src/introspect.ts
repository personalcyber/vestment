import { z } from "zod";

export interface FieldInfo {
  key: string; kind: "string" | "number" | "boolean" | "enum" | "lines" | "json"; options?: (string | number)[]; min?: number; max?: number; value: unknown;
  /** The plain-language explanation written with `.describe()` in the section's schema; shown under the control. */
  description?: string;
  /** A date or time the editor offers a picker for: date (YYYY-MM-DD), time (HH:MM), or the display-text kinds that hold what a visitor reads (a time like "7:30 pm", a date written out). */
  format?: "date" | "time" | "time-text" | "date-text";
  /** The field may be left empty (so the picker offers Clear). */
  allowEmpty?: boolean;
  /** For arrays of simple objects (cards, plans, questions…): the item fields and a blank template. */
  item?: { fields: FieldInfo[]; blank: Record<string, unknown>; max?: number; min?: number };
}

/** `.describe()` can sit on any wrapper (`.default(x).describe()` is on the default), so look through them all. */
function describedBy(t: z.ZodTypeAny): string | undefined {
  while (t) { if (t.description) return t.description; const inner = (t as any)._def?.innerType; if (!inner) return undefined; t = inner; }
  return undefined;
}
function unwrap(t: z.ZodTypeAny): z.ZodTypeAny {
  while (t instanceof z.ZodDefault || t instanceof z.ZodOptional) t = (t as any)._def.innerType;
  return t;
}
/** Describe the top-level fields of an object schema so a generic settings panel can be generated. */
const blankOf = (f: FieldInfo): unknown => (f.kind === "string" ? "" : f.kind === "number" ? (f.min ?? 0) : f.kind === "boolean" ? false : f.kind === "enum" ? f.options?.[0] : f.kind === "lines" ? [] : f.kind === "json" ? (Array.isArray(f.value) ? [] : null) : null);
/** Fields of an object schema WITHOUT requiring defaults (array items may have required fields). */
function itemFields(obj: z.ZodObject<any>): FieldInfo[] {
  return Object.entries(obj.shape as Record<string, z.ZodTypeAny>).map(([key, raw]) => {
    const t = unwrap(raw); const hasDef = raw instanceof z.ZodDefault; const value = hasDef ? (raw as any)._def.defaultValue() : undefined;
    return withDesc(describeOne(key, t, value), raw);
  });
}
const DATE_RE = "^\\d{4}-\\d{2}-\\d{2}$", TIME_RES = ["^([01]\\d|2[0-3]):[0-5]\\d$", "^(\\d{1,2}:\\d{2})?$"];
/** Which picker a string field gets: from its pattern (a date or a 24-hour time), or from a tag put on it with `asFormat` in the section's schema. */
function formatOf(t: z.ZodTypeAny): Pick<FieldInfo, "format" | "allowEmpty"> {
  const tag = (t as any)._def?.gbFormat as FieldInfo["format"] | undefined; const empty = (x: z.ZodTypeAny) => x.safeParse("").success;
  if (t instanceof z.ZodUnion) { const o = (t as any).options as z.ZodTypeAny[]; const str = o.find((x) => x instanceof z.ZodString); if (str && o.some((x) => x instanceof z.ZodLiteral && (x as any).value === "") && formatOf(str).format === "date") return { format: "date", allowEmpty: true }; return {}; }
  if (!(t instanceof z.ZodString)) return {};
  if (tag) return { format: tag, allowEmpty: empty(t) };
  const re = ((t as any)._def.checks as { kind: string; regex?: RegExp }[]).find((c) => c.kind === "regex")?.regex?.source;
  if (re === DATE_RE) return { format: "date", allowEmpty: empty(t) }; if (re && TIME_RES.includes(re)) return { format: "time", allowEmpty: empty(t) };
  return {};
}
/** Description marker for settings kept only so older saved themes still parse; the editor does not show them. */
export const UNUSED = "@unused";
function withDesc(f: FieldInfo, raw: z.ZodTypeAny): FieldInfo { const d = describedBy(raw); return d ? { ...f, description: d } : f; }
function describeOne(key: string, t: z.ZodTypeAny, value: unknown): FieldInfo {
  if (t instanceof z.ZodString) return { key, kind: "string", value, ...formatOf(t) };
  if (t instanceof z.ZodBoolean) return { key, kind: "boolean", value };
  if (t instanceof z.ZodNumber) {
    const c = (t as any)._def.checks as { kind: string; value: number }[];
    return { key, kind: "number", value, min: c.find((x) => x.kind === "min")?.value, max: c.find((x) => x.kind === "max")?.value };
  }
  if (t instanceof z.ZodEnum) return { key, kind: "enum", options: (t as any).options, value };
  if (t instanceof z.ZodUnion && formatOf(t).format) return { key, kind: "string", value, ...formatOf(t) };
  if (t instanceof z.ZodUnion && (t as any).options.every((o: any) => o instanceof z.ZodLiteral))
    return { key, kind: "enum", options: (t as any).options.map((o: any) => o.value), value };
  if (t instanceof z.ZodArray) {
    const el = unwrap((t as any)._def.type);
    if (el instanceof z.ZodString) return { key, kind: "lines", value };
    const f: FieldInfo = { key, kind: "json", value };
    if (el instanceof z.ZodObject) {
      const fields = itemFields(el);
      if (fields.every((x) => x.kind !== "json")) {
        const blank = Object.fromEntries(fields.map((x) => [x.key, x.value !== undefined ? x.value : blankOf(x)]));
        f.item = { fields, blank, max: (t as any)._def.maxLength?.value, min: (t as any)._def.minLength?.value };
      }
    }
    return f;
  }
  return { key, kind: "json", value };
}
/** Describe the top-level fields of an object schema so a generic settings panel can be generated. */
export function describeFields(schema: z.ZodTypeAny): FieldInfo[] {
  const obj = unwrap(schema);
  if (!(obj instanceof z.ZodObject)) return [];
  const defaults = obj.parse({});
  return Object.entries(obj.shape as Record<string, z.ZodTypeAny>).map(([key, raw]) => withDesc(describeOne(key, unwrap(raw), (defaults as any)[key]), raw)).filter((f) => f.description !== UNUSED);
}
