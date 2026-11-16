import { describe, it, expect } from "vitest";
import { deflateSync } from "node:zlib";
import { imageInfo } from "../src/imgsize.ts";

const png = (w: number, h: number) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
describe("imageInfo", () => {
  it("reads PNG, GIF, JPEG and WebP sizes from their headers", () => {
    expect(imageInfo(png(512, 256))).toMatchObject({ kind: "png", width: 512, height: 256 });
    const gif = new Uint8Array(20); gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 90, 1, 45, 0]); expect(imageInfo(gif)).toMatchObject({ kind: "gif", width: 346, height: 45 });
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x01, 0x2c, 0x02, 0x58, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0, 0, 0, 0]); expect(imageInfo(jpg)).toMatchObject({ kind: "jpg", width: 600, height: 300 });
    const vp8x = new Uint8Array(34); vp8x.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58]); vp8x.set([0xff, 0x01, 0], 24); vp8x.set([0xff, 0x00, 0], 27); expect(imageInfo(vp8x)).toMatchObject({ kind: "webp", width: 512, height: 256 });
  });
  it("rejects everything else, including scripts disguised by extension and truncated files", () => {
    expect(imageInfo(new TextEncoder().encode("<svg onload=alert(1)></svg>"))).toBeUndefined(); expect(imageInfo(new Uint8Array(0))).toBeUndefined();
    expect(imageInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined(); expect(imageInfo(deflateSync(Buffer.from("hello")))).toBeUndefined();
    expect(imageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]))).toBeUndefined(); // JPEG with no frame header: no invented size
  });
});
