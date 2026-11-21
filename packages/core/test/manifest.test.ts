import { describe, it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { createTheme, applyCommand, withManifest, readManifest, zipFiles, MANIFEST_FILE, type Files } from "../src/index.ts";

const FILE = "abcdef0123456789.png";
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const themeWithPicture = () => applyCommand(createTheme("My theme", "my-theme"), { op: "addSection", page: "home", type: "split", settings: { image: `asset:${FILE}`, title: "Hello" } });
const filesFor = (t: ReturnType<typeof themeWithPicture>): Files => new Map<string, string | Uint8Array>([["package.json", "{}"], [`assets/images/${FILE}`, PNG]]);
const zipOf = (entries: Record<string, Uint8Array | string>) => zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])));
const manifestZip = (m: unknown, extra: Record<string, Uint8Array | string> = {}) => zipOf({ [MANIFEST_FILE]: JSON.stringify(m), ...extra });

describe("theme manifest", () => {
  it("round-trips the model and the pictures it uses", () => {
    const t = themeWithPicture(); const files = filesFor(t);
    withManifest(files, t, (f) => (f === FILE ? { alt: "A hill", credit: "Someone" } : undefined));
    const r = readManifest(zipFiles(files));
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.theme).toEqual(t);
    const img = r.images.get(FILE)!; expect(img.alt).toBe("A hill"); expect(img.credit).toBe("Someone"); expect([...img.bytes]).toEqual([...PNG]);
  });
  it("puts the manifest at the zip root, not under assets/", () => {
    const t = themeWithPicture(); const files = filesFor(t); withManifest(files, t, () => undefined);
    expect(files.has(MANIFEST_FILE)).toBe(true); expect([...files.keys()].filter((k) => k.endsWith(MANIFEST_FILE) && k !== MANIFEST_FILE)).toEqual([]);
    expect(JSON.parse(files.get(MANIFEST_FILE) as string).format).toBe(1);
  });
  it("holds no secrets: only format, generator, theme and images", () => {
    const t = themeWithPicture(); const files = filesFor(t); withManifest(files, t, () => undefined);
    expect(Object.keys(JSON.parse(files.get(MANIFEST_FILE) as string)).sort()).toEqual(["fonts", "format", "generator", "images", "theme"]);
  });
  it("reports a zip with no manifest", () => {
    const r = readManifest(zipOf({ "package.json": "{}" })); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toBe("no-manifest");
  });
  it("reports something that is not a zip", () => {
    const r = readManifest(new Uint8Array([1, 2, 3, 4])); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toBe("not-a-zip");
  });
  it("refuses entry names that escape the theme", () => {
    for (const bad of ["../evil", "/etc/evil", "a\\b"]) {
      const r = readManifest(manifestZip({ format: 1, theme: {}, images: {} }, { [bad]: "x" })); expect(r.ok, bad).toBe(false); if (!r.ok) expect(r.reason, bad).toBe("unsafe");
    }
  });
  it("refuses zips declaring too much data or too many entries before inflating", () => {
    const big = readManifest(zipOf({ [MANIFEST_FILE]: "{}", "a.bin": new Uint8Array(5000) }), { bytes: 1000 }); expect(big.ok).toBe(false); if (!big.ok) expect(big.reason).toBe("too-large");
    const many = readManifest(zipOf(Object.fromEntries([...Array(20)].map((_, i) => [`f${i}.txt`, "x"]))), { entries: 5 }); expect(many.ok).toBe(false); if (!many.ok) expect(many.reason).toBe("too-large");
  });
  it("refuses a newer format and an invalid model with a clear reason", () => {
    const newer = readManifest(manifestZip({ format: 2, theme: themeWithPicture(), images: {} })); expect(newer.ok).toBe(false); if (!newer.ok) { expect(newer.reason).toBe("newer-format"); expect(newer.message).toMatch(/newer/i); }
    const bad = readManifest(manifestZip({ format: 1, theme: { name: "" }, images: {} })); expect(bad.ok).toBe(false); if (!bad.ok) expect(bad.reason).toBe("bad-manifest");
    const junk = readManifest(zipOf({ [MANIFEST_FILE]: "not json" })); expect(junk.ok).toBe(false); if (!junk.ok) expect(junk.reason).toBe("bad-manifest");
  });
  it("leaves out pictures the zip does not contain", () => {
    const t = themeWithPicture(); const files: Files = new Map([["package.json", "{}"]]); withManifest(files, t, () => undefined);
    const r = readManifest(zipFiles(files)); expect(r.ok).toBe(true); if (r.ok) expect(r.images.size).toBe(0);
  });
});

/** Set the uncompressed-size fields of every entry in a zip to 1, as a hostile zip would, so only a real byte counter can stop it. */
const lieAboutSize = (zip: Uint8Array) => {
  const out = new Uint8Array(zip); const dv = new DataView(out.buffer);
  for (let i = 0; i + 30 < out.length; i++) {
    if (dv.getUint32(i, true) === 0x04034b50) dv.setUint32(i + 22, 1, true);
    if (dv.getUint32(i, true) === 0x02014b50) dv.setUint32(i + 24, 1, true);
  }
  return out;
};

describe("hostile zips and the cost of reading them", () => {
  const bomb = () => { const t = themeWithPicture(); const files = filesFor(t); files.set(`assets/images/${FILE}`, new Uint8Array(4 * 1024 * 1024)); withManifest(files, t, () => undefined); return lieAboutSize(zipFiles(files)); };
  it("stops inflating once the real output passes the limit, whatever the headers claim", () => {
    const t0 = Date.now(); const r = readManifest(bomb(), { bytes: 100_000 });
    expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toBe("too-large"); expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("reads only the manifest when pictures are not needed (listing), without inflating them", () => {
    const r = readManifest(bomb(), { bytes: 100_000, images: false });
    expect(r.ok).toBe(true); if (r.ok) { expect(r.images.size).toBe(0); expect(r.theme.name).toBe("My theme"); }
  });
});

describe("what the manifest carries", () => {
  const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3, 4]); const FONT = "0123456789abcdef.woff2";
  it("carries uploaded fonts like pictures", () => {
    const t = applyCommand(createTheme("F", "f"), { op: "updateDesign", patch: { fonts: [{ family: "Mine", file: `asset:${FONT}`, weight: 400, style: "normal" }] } } as any);
    const files: Files = new Map<string, string | Uint8Array>([["package.json", "{}"], [`assets/fonts/${FONT}`, WOFF2]]); withManifest(files, t, () => undefined);
    const r = readManifest(zipFiles(files)); expect(r.ok).toBe(true); if (!r.ok) return;
    expect([...r.fonts.get(FONT)!.bytes]).toEqual([...WOFF2]);
  });
  it("blanks a private Google Calendar address (it is a secret) but keeps a public one", () => {
    const priv = "https://calendar.google.com/calendar/ical/me%40gmail.com/private-0123456789abcdef0123456789abcdef/basic.ics";
    const pub = "https://calendar.google.com/calendar/ical/club%40group.calendar.google.com/public/basic.ics";
    const withCal = (url: string) => { const t = createTheme("C", "c"); return { ...t, design: { ...t.design, calendar: { ...t.design.calendar, google: url } } } as typeof t; };
    const a: Files = new Map([["package.json", "{}"]]); withManifest(a, withCal(priv), () => undefined);
    expect(a.get(MANIFEST_FILE) as string).not.toContain("private-"); expect(JSON.parse(a.get(MANIFEST_FILE) as string).theme.design.calendar.google).toBe("");
    const b: Files = new Map([["package.json", "{}"]]); withManifest(b, withCal(pub), () => undefined);
    expect(b.get(MANIFEST_FILE) as string).toContain("/public/basic.ics");
  });
});

describe("zips written by streaming zippers (data descriptors, like many servers produce)", () => {
  it("reads a zip whose sizes follow the data instead of preceding it", () => {
    const zip = Uint8Array.from(atob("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"), (c) => c.charCodeAt(0));
    expect(zip[6] & 8).toBe(8); // the data-descriptor flag is set
    const r = readManifest(zip); expect(r.ok).toBe(true); if (r.ok) expect(r.theme.name).toBe("Streamed");
  });
});

describe("legacy manifest name", () => {
  it("imports a zip whose manifest is still called ghostbuilder.json", () => {
    const t = themeWithPicture(); const files = filesFor(t); withManifest(files, t, () => undefined);
    expect(MANIFEST_FILE).toBe("vestment.json");
    const legacy = new Map(files); legacy.set("ghostbuilder.json", legacy.get(MANIFEST_FILE)!); legacy.delete(MANIFEST_FILE);
    const r = readManifest(zipFiles(legacy)); expect(r.ok).toBe(true);
    if (r.ok) expect(r.theme).toEqual(t);
  });
});
