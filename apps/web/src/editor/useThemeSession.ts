import { useMemo, useRef, useSyncExternalStore } from "react";
import { api } from "../api.ts";
import { createThemeSession } from "./themeSession.ts";

/** The editing session for one theme (see themeSession.ts), as React state. `onError` is read when a call fails, so it may change between renders. */
export function useThemeSession(themeId: string, onError: (e: unknown) => void) {
  const err = useRef(onError); err.current = onError;
  const session = useMemo(() => createThemeSession(themeId, api, (e) => err.current(e)), [themeId]);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  return { session, ...state };
}
