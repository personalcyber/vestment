import type { SectionMeta, Site, ThemeView } from "../api.ts";

/** The validator's verdict on the theme (the "Check" button). */
export type Report = { ok: boolean; errors: { rule: string }[]; warnings: { rule: string }[]; buildWarnings: string[] };
export type SavedSection = { id: string; name: string; type: string; settings: Record<string, unknown> };
export type VersionRow = { id: string; kind: string; label: string | null; created: number };
export type SessionState = { view: ThemeView | null; meta: SectionMeta[]; sites: Site[]; mine: SavedSection[]; report: Report | null; versions: VersionRow[] | null };
/** What the session needs from the server connection (the editor passes the real `api`; tests pass a fake). */
export type SessionApi = { get<T>(path: string): Promise<T>; post<T>(path: string, body?: unknown): Promise<T> };

/**
 * One editing session on one theme: the theme as the server last returned it, the section list, the connected sites, the Wardrobe, the last
 * check report and the version list, plus every change the editor makes to them (apply commands, undo/redo, validate, save to the Wardrobe,
 * version history). It holds no React: the editor subscribes to it, and tests drive it with a fake server. Failures go to `onError` and leave
 * the state as it was.
 */
export function createThemeSession(themeId: string, api: SessionApi, onError: (e: unknown) => void) {
  let state: SessionState = { view: null, meta: [], sites: [], mine: [], report: null, versions: null };
  const subs = new Set<() => void>();
  const set = (patch: Partial<SessionState>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
  const path = (rest = "") => `/api/themes/${themeId}${rest}`;
  /** Run a server call; on failure report it and return undefined. */
  const attempt = async <T>(fn: () => Promise<T>): Promise<T | undefined> => { try { return await fn(); } catch (e) { onError(e); return undefined; } };

  const openVersions = async () => { const v = await attempt(() => api.get<VersionRow[]>(path("/versions"))); if (v) set({ versions: v }); };

  return {
    getState: () => state,
    subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },

    /** Fetch everything the editor needs. Returns the theme and sites so the caller can react (focus, default site), or null on failure. */
    async load(): Promise<{ view: ThemeView; sites: Site[] } | null> {
      const r = await attempt(async () => {
        const [view, meta, sites] = await Promise.all([api.get<ThemeView>(path()), api.get<SectionMeta[]>("/api/sections"), api.get<Site[]>("/api/sites")]);
        const mine = await api.get<SavedSection[]>("/api/my-sections");
        set({ view, meta, sites, mine }); return { view, sites };
      });
      return r ?? null;
    },
    /** Apply commands (one undo step). True when the server accepted them. */
    async send(commands: unknown[]): Promise<boolean> {
      const v = await attempt(() => api.post<ThemeView>(path("/commands"), { commands }));
      if (!v) return false; set({ view: v, report: null }); return true;
    },
    async hist(dir: "undo" | "redo") { const v = await attempt(() => api.post<ThemeView>(path(`/${dir}`))); if (v) set({ view: v, report: null }); },
    /** Another part of the editor (assistant, restore) produced a new theme view. */
    replace(view: ThemeView) { set({ view, report: null }); },
    /** Fetch the theme again (after something changed it outside the command path, such as a font upload). */
    async refresh() { const v = await attempt(() => api.get<ThemeView>(path())); if (v) set({ view: v }); },
    setReport(report: Report | null) { set({ report }); },
    async validate() { const r = await attempt(() => api.post<Report>(path("/validate"))); if (r) set({ report: r }); },

    async saveToWardrobe(name: string, type: string, settings: Record<string, unknown>): Promise<boolean> {
      const mine = await attempt(async () => { await api.post("/api/my-sections", { name, type, settings }); return api.get<SavedSection[]>("/api/my-sections"); });
      if (!mine) return false; set({ mine }); return true;
    },

    openVersions,
    closeVersions() { set({ versions: null }); },
    async saveVersion(label?: string) { await attempt(() => api.post(path("/versions"), { label })); await openVersions(); },
    async restoreVersion(versionId: string) {
      const v = await attempt(() => api.post<ThemeView>(path(`/versions/${versionId}/restore`)));
      if (v) set({ view: v, versions: null });
    },
  };
}
