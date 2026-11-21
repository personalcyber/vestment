import { readFileSync } from "node:fs";

/** The release this code is (root package.json), shown in Administration → Updates and by the MCP server. VESTMENT_VERSION overrides it. */
export const VERSION: string = (() => {
  if (process.env.VESTMENT_VERSION) return process.env.VESTMENT_VERSION;
  try { return String(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).version || "unknown"); } catch { return "unknown"; }
})();
