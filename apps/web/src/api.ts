export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, any> = {}) { super(message); }
}
async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method, credentials: "same-origin",
    headers: { "x-gb-csrf": "1", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({} as any));
    const detail = j.issues ? ": " + j.issues.map((i: any) => `${i.path} ${i.message}`).join("; ") : "";
    throw new ApiError(res.status, (j.error ?? `Request failed (${res.status})`) + detail, j);
  }
  return res.json() as Promise<T>;
}
export const api = {
  get: <T,>(p: string) => req<T>("GET", p),
  post: <T,>(p: string, b: unknown = {}) => req<T>("POST", p, b),
  patch: <T,>(p: string, b: unknown) => req<T>("PATCH", p, b),
  put: <T,>(p: string, b: unknown) => req<T>("PUT", p, b),
  del: <T,>(p: string) => req<T>("DELETE", p),
  /** POST a raw file body (images) and return the JSON reply. */
  async postFile<T>(path: string, file: File): Promise<T> {
    const res = await fetch(path, { method: "POST", headers: { "x-gb-csrf": "1" }, body: file });
    const j = await res.json().catch(() => ({} as any)); if (!res.ok) throw new ApiError(res.status, j.error ?? "Upload failed", j); return j as T;
  },
  async upload(file: File): Promise<{ ref: string }> {
    const res = await fetch("/api/assets", { method: "POST", headers: { "x-gb-csrf": "1" }, body: file });
    if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? "Upload failed");
    return res.json();
  },
};

export type FieldInfo = { key: string; kind: "string" | "number" | "boolean" | "enum" | "lines" | "json"; options?: (string | number)[]; min?: number; max?: number; value: unknown; item?: { fields: FieldInfo[]; blank: Record<string, unknown>; max?: number; min?: number } };
export type SectionMeta = { type: string; label: string; category: string; description?: string; pages: string[]; global: boolean; defaults: Record<string, unknown>; fields: FieldInfo[] };
export type Section = { id: string; type: string; settings: Record<string, any> };
export type Design = Record<string, any>;
export type ThemeDoc = {
  name: string; slug: string; design: Design; header: Section; footer: Section;
  pages: Record<string, Section[]>; strings: Record<string, string>; archive?: "own" | "shared";
};
export type ThemeView = { id: string; siteId: string | null; head: number; canUndo: boolean; canRedo: boolean; theme: ThemeDoc };
export type Site = { id: string; name: string; ghostUrl: string; hasAdminKey: boolean; hasStaffToken: boolean };
export type Step = { name: string; status: string; ms?: number; note?: string };
export const PAGES = ["home", "posts", "post", "page", "tag", "author", "error"] as const;
