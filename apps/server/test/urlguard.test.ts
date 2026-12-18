import { describe, it, expect } from "vitest";
import { checkResearchUrl, checkResearchUrlResolved, isPrivateIp } from "../src/urlGuard.ts";

describe("research URL guard", () => {
  it("accepts public http and https addresses", () => {
    expect(checkResearchUrl("https://example.com/a?b=1#c")).toEqual({ ok: true, url: "https://example.com/a?b=1#c" });
    expect(checkResearchUrl(" http://news.example.org ")).toMatchObject({ ok: true });
    expect(checkResearchUrl("https://8.8.8.8/x")).toMatchObject({ ok: true });
  });
  it.each([
    "javascript:alert(1)", "file:///etc/passwd", "ftp://example.com/x", "not a url", "",
    "https://user:pw@example.com/", "http://localhost/", "http://LOCALHOST:3002/", "http://app.localhost/", "http://printer.local/", "http://db.internal/", "http://intranet/",
    "http://127.0.0.1/", "http://10.0.0.5/", "http://192.168.1.1/", "http://172.16.0.1/", "http://172.31.255.255/", "http://169.254.169.254/latest/meta-data", "http://100.64.0.1/",
    "http://0.0.0.0/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:7f00:1]/", "http://[fd00::1]/", "http://[fe80::1]/",
    "http://2130706433/", "http://0x7f000001/", "http://0177.0.0.1/", "http://127.1/",
  ])("refuses %s", (u) => { expect(checkResearchUrl(u)).toMatchObject({ ok: false }); });
  it("classifies addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.0.9", "169.254.169.254", "::1", "fc00::1", "fe80::2", "::ffff:10.0.0.1"]) expect(isPrivateIp(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) expect(isPrivateIp(ip)).toBe(false);
  });
  it("refuses a public-looking name that resolves to a private address, and a name that does not resolve", async () => {
    expect(await checkResearchUrlResolved("https://example.com/x", async () => ["93.184.216.34"])).toMatchObject({ ok: true });
    expect(await checkResearchUrlResolved("https://sneaky.example.com/", async () => ["93.184.216.34", "10.0.0.7"])).toMatchObject({ ok: false });
    expect(await checkResearchUrlResolved("https://gone.example.com/", async () => { throw new Error("ENOTFOUND"); })).toMatchObject({ ok: false });
    expect(await checkResearchUrlResolved("https://gone.example.com/", async () => [])).toMatchObject({ ok: false });
  });
});
