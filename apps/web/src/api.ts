export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, any> = {}) { super(message); }
}
/** Who is signed in and what they may do (GET /api/auth/me). */
export type Me = { userId: string; username: string; role: "owner" | "admin" | "user"; method: string; needsEnrolment: boolean; sites: { siteId: string; role: "viewer" | "editor" | "manager" }[]; perms: string[] };
/** The app registers one handler that asks for the password again; a request that answers `reauth_required` waits for it, then retries once. */
let reauthHandler: (() => Promise<boolean>) | null = null;
export const setReauthHandler = (h: (() => Promise<boolean>) | null) => { reauthHandler = h; };
export const requireReauth = (): Promise<boolean> => (reauthHandler ? reauthHandler() : Promise.resolve(false));
async function req<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  const res = await fetch(path, {
    method, credentials: "same-origin",
    headers: { "x-gb-csrf": "1", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({} as any));
    if (res.status === 403 && j.code === "reauth_required" && reauthHandler && !retried && (await reauthHandler())) return req<T>(method, path, body, true);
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
  /** POST JSON or a form and return the raw Response (downloads, multipart); asks for the password again once when the server wants a fresh sign-in. */
  async raw(path: string, body: unknown, retried = false): Promise<Response> {
    const form = body instanceof FormData;
    const res = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "x-gb-csrf": "1", ...(form ? {} : { "content-type": "application/json" }) }, body: form ? body : JSON.stringify(body) });
    if (res.status === 403 && reauthHandler && !retried) { const j = await res.clone().json().catch(() => ({} as any)); if (j.code === "reauth_required" && (await reauthHandler())) return api.raw(path, body, true); }
    return res;
  },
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

export type FieldInfo = { key: string; kind: "string" | "number" | "boolean" | "enum" | "lines" | "json"; options?: (string | number)[]; min?: number; max?: number; value: unknown; description?: string; format?: "date" | "time" | "time-text" | "date-text"; allowEmpty?: boolean; item?: { fields: FieldInfo[]; blank: Record<string, unknown>; max?: number; min?: number } };
export type SectionMeta = { type: string; label: string; category: string; description?: string; pages: string[]; global: boolean; defaults: Record<string, unknown>; fields: FieldInfo[] };
export type Section = { id: string; type: string; settings: Record<string, any> };
export type Design = Record<string, any>;
type ThemeDoc = {
  name: string; slug: string; design: Design; header: Section; footer: Section;
  pages: Record<string, Section[]>; strings: Record<string, string>; archive?: "own" | "shared";
  /** What an AI caller learned by interviewing the person (FR-AI-06). Absent on themes made by hand. */
  brief?: Brief;
};
export const BRIEF_AREAS = [["purpose", "Purpose and audience"], ["content", "Kind of site and pages"], ["voice", "Voice and tone"], ["look", "Look"], ["realContent", "Real content"], ["constraints", "Constraints"]] as const;
export type BriefArea = (typeof BRIEF_AREAS)[number][0];
export type Brief = { status: "interviewing" | "approved"; skipped: boolean; confidence: number; areas: Partial<Record<BriefArea, { value: string; confidence: number; source: "asked" | "looked-up" | "assumed" }>>; direction: string; assumptions: string[] };
export type ThemeView = { id: string; /** time of the last change; the stored thumbnail is keyed to it */ updated?: number; /** the stored dashboard picture shows this version */ thumbFresh?: boolean; siteId: string | null; originTemplateId?: string | null; originName?: string | null; access?: "viewer" | "editor" | "manager"; head: number; canUndo: boolean; canRedo: boolean; theme: ThemeDoc };
export type Site = { id: string; name: string; ghostUrl: string; hasAdminKey: boolean; hasStaffToken: boolean };
export type Step = { name: string; status: string; ms?: number; note?: string };
export const PAGES = ["home", "posts", "post", "page", "tag", "author", "error"] as const;
