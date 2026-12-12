/** Shared by the theme engine (markup) and the server (validation) so the two can never disagree about field names. */
export interface FormField { label: string; type: "text" | "email" | "tel" | "date" | "time" | "number" | "textarea" | "select" | "checkbox"; required?: boolean; placeholder?: string; options?: string[] }

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
/** Stable, unique, URL-safe field names derived from labels ("Your name" -> "your_name"). */
export function fieldNames(fields: { label: string }[]): string[] {
  const used = new Set<string>(["_hp", "formid"]); const out: string[] = [];
  fields.forEach((f, i) => { let base = slug(f.label) || `field_${i + 1}`; let n = base; for (let k = 2; used.has(n); k++) n = `${base}_${k}`; used.add(n); out.push(n); });
  return out;
}
