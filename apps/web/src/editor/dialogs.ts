/** The panels, dialogs and disclosures of the editor that can be open. Several may be open at once, so the state is a set of names. */
export type Dialog = "help" | "site" | "settings" | "assistant" | "phoneCheck" | "forms" | "words" | "images" | "picker" | "add";

export const opened = (s: ReadonlySet<Dialog>, d: Dialog): ReadonlySet<Dialog> => (s.has(d) ? s : new Set(s).add(d));
export const closed = (s: ReadonlySet<Dialog>, d: Dialog): ReadonlySet<Dialog> => { if (!s.has(d)) return s; const n = new Set(s); n.delete(d); return n; };
export const toggled = (s: ReadonlySet<Dialog>, d: Dialog): ReadonlySet<Dialog> => (s.has(d) ? closed(s, d) : opened(s, d));
export const withState = (s: ReadonlySet<Dialog>, d: Dialog, on: boolean): ReadonlySet<Dialog> => (on ? opened(s, d) : closed(s, d));
