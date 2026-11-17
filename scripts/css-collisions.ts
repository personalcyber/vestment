// Dev helper: classes whose rules appear in more than one section's CSS (a likely naming collision).
import { registry } from "@ghost-editor/core";
const owners = new Map<string, Set<string>>();
for (const d of registry.values()) for (const m of (d.css ?? "").matchAll(/\.(gb-[a-z0-9-]+)/g)) (owners.get(m[1]) ?? owners.set(m[1], new Set()).get(m[1])!).add(d.type);
for (const [c, o] of owners) if (o.size > 1) console.log(c, [...o].join(", "));
