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
    expect(Object.keys(JSON.parse(files.get(MANIFEST_FILE) as string)).sort()).toEqual(["format", "generator", "images", "theme"]);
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
