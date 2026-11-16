import { z } from "zod";

export interface FieldInfo { key: string; kind: "string" | "number" | "boolean" | "enum" | "json"; options?: (string | number)[]; min?: number; max?: number; value: unknown }

function unwrap(t: z.ZodTypeAny): z.ZodTypeAny {
  while (t instanceof z.ZodDefault || t instanceof z.ZodOptional) t = (t as any)._def.innerType;
  return t;
}
/** Describe the top-level fields of an object schema so a generic settings panel can be generated. */
export function describeFields(schema: z.ZodTypeAny): FieldInfo[] {
  const obj = unwrap(schema);
  if (!(obj instanceof z.ZodObject)) return [];
  const defaults = obj.parse({});
  return Object.entries(obj.shape as Record<string, z.ZodTypeAny>).map(([key, raw]) => {
    const t = unwrap(raw); const value = (defaults as any)[key];
    if (t instanceof z.ZodString) return { key, kind: "string", value } as FieldInfo;
    if (t instanceof z.ZodBoolean) return { key, kind: "boolean", value };
    if (t instanceof z.ZodNumber) {
      const c = (t as any)._def.checks as { kind: string; value: number }[];
      return { key, kind: "number", value, min: c.find((x) => x.kind === "min")?.value, max: c.find((x) => x.kind === "max")?.value };
    }
    if (t instanceof z.ZodEnum) return { key, kind: "enum", options: (t as any).options, value };
    if (t instanceof z.ZodUnion && (t as any).options.every((o: any) => o instanceof z.ZodLiteral))
      return { key, kind: "enum", options: (t as any).options.map((o: any) => o.value), value };
    return { key, kind: "json", value };
  });
}
