

/** Copied sections and list items live in localStorage, so they can be pasted on another page, another theme, or after a reload. */
export type SecClip = { type: string; settings: Record<string, unknown> };
export const loadClip = (): SecClip | null => { try { const v = JSON.parse(localStorage.getItem("gb-clip") ?? "null"); return v && typeof v.type === "string" && v.settings && typeof v.settings === "object" ? v : null; } catch { return null; } };
export const saveClip = (c: SecClip) => { try { localStorage.setItem("gb-clip", JSON.stringify(c)); } catch { /* storage unavailable: the copy still works until reload */ } };
type ItemClip = { keys: string[]; item: Record<string, unknown> };
export const loadItemClip = (): ItemClip | null => { try { const v = JSON.parse(localStorage.getItem("gb-clip-item") ?? "null"); return v && Array.isArray(v.keys) && v.item && typeof v.item === "object" ? v : null; } catch { return null; } };
export const saveItemClip = (c: ItemClip) => { try { localStorage.setItem("gb-clip-item", JSON.stringify(c)); } catch { /* ignore */ } };
export const sameKeys = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
export const IMAGE_KEYS = new Set(["image", "photo", "avatar", "bgImage", "bgPoster", "leftImage", "rightImage"]);
