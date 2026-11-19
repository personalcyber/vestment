import { z } from "zod";

export interface FieldInfo {
  key: string; kind: "string" | "number" | "boolean" | "enum" | "lines" | "json"; options?: (string | number)[]; min?: number; max?: number; value: unknown;
  /** The plain-language explanation written with `.describe()` in the section's schema; shown under the control. */
  description?: string;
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
function withDesc(f: FieldInfo, raw: z.ZodTypeAny): FieldInfo { const d = describedBy(raw); return d ? { ...f, description: d } : f; }
function describeOne(key: string, t: z.ZodTypeAny, value: unknown): FieldInfo {
  if (t instanceof z.ZodString) return { key, kind: "string", value };
  if (t instanceof z.ZodBoolean) return { key, kind: "boolean", value };
  if (t instanceof z.ZodNumber) {
    const c = (t as any)._def.checks as { kind: string; value: number }[];
    return { key, kind: "number", value, min: c.find((x) => x.kind === "min")?.value, max: c.find((x) => x.kind === "max")?.value };
  }
  if (t instanceof z.ZodEnum) return { key, kind: "enum", options: (t as any).options, value };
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
  return Object.entries(obj.shape as Record<string, z.ZodTypeAny>).map(([key, raw]) => withDesc(describeOne(key, unwrap(raw), (defaults as any)[key]), raw));
}
