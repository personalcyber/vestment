// Preload: run any scripts/*.cjs browser script in another engine. Usage:
//   GB_BROWSER=webkit NODE_OPTIONS="-r ./scripts/pw-browser.cjs" NODE_PATH=... node scripts/e2e-m28.cjs     (GB_BROWSER = chromium | firefox | webkit)
// The scripts ask for `chromium` from "playwright"; this hands them the chosen engine instead.
const Module = require("node:module"); const orig = Module._load; const which = process.env.GB_BROWSER;
if (which && which !== "chromium") Module._load = function (request, ...rest) { const m = orig.call(this, request, ...rest); return request === "playwright" ? Object.assign(Object.create(m), { chromium: m[which] }) : m; };
