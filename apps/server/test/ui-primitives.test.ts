import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup as r } from "react-dom/server";
import { Button, Field, Icon } from "../../web/src/ui/index.ts";

describe("editor ui primitives", () => {
  it("Button defaults to type=button and maps variant/size to classes", () => {
    const m = r(h(Button, { variant: "primary", size: "sm", children: "Save" }));
    expect(m).toContain('type="button"'); expect(m).toContain("ui-btn--primary"); expect(m).toContain("ui-btn--sm"); expect(m).toContain("<span>Save</span>");
  });
  it("busy Button is aria-busy and aria-disabled, with a spinner", () => {
    const m = r(h(Button, { busy: true, children: "Deploy" }));
    expect(m).toContain('aria-busy="true"'); expect(m).toContain('aria-disabled="true"'); expect(m).toContain("ui-spin");
  });
  it("disabled Button with a reason exposes it as title and screen-reader text", () => {
    const m = r(h(Button, { disabled: true, disabledReason: "Connect a site first", children: "Deploy" }));
    expect(m).toContain('title="Connect a site first"'); expect(m).toContain("ui-sr"); expect(m).not.toContain(" disabled=");
  });
  it("icon-only Button keeps its aria-label and has no visible text span", () => {
    const m = r(h(Button, { iconOnly: "x", "aria-label": "Close" }));
    expect(m).toContain('aria-label="Close"'); expect(m).toContain("ui-btn--icon"); expect(m).not.toContain("<span>");
  });
  it("Icon is decorative unless labelled", () => {
    expect(r(h(Icon, { name: "check" }))).toContain('aria-hidden="true"');
    const m = r(h(Icon, { name: "check", label: "Done" })); expect(m).toContain('role="img"'); expect(m).toContain('aria-label="Done"'); expect(m).not.toContain("aria-hidden");
  });
  it("Field ties label, hint and error to the control", () => {
    const m = r(h(Field, { label: "Name", hint: "Shown to visitors", error: "Required", required: true, children: (p) => h("input", p) }));
    const id = /for="([^"]+)"/.exec(m)![1];
    expect(m).toContain(`id="${id}"`); expect(m).toContain('aria-invalid="true"'); expect(m).toContain('aria-required="true"');
    expect(m).toContain(`${id}-hint`); expect(m).toContain(`${id}-err`); expect(m).toContain('role="alert"');
  });
  it("Field without hint or error sets no describedby", () => {
    expect(r(h(Field, { label: "Name", children: (p) => h("input", p) }))).not.toContain("aria-describedby");
  });
});

import { Tabs, Banner, Toast, EmptyState, EmptyRow, Loading } from "../../web/src/ui/index.ts";
describe("editor ui primitives: feedback and navigation", () => {
  const items = [{ id: "a", label: "One" }, { id: "b", label: "Two" }, { id: "c", label: "Three" }] as const;
  it("Tabs: role=tab, one tab stop, selected state, variant classes", () => {
    const m = r(h(Tabs, { items, value: "b", onChange: () => {}, label: "Kinds", variant: "segmented" }));
    expect(m).toContain('role="tablist"'); expect(m).toContain('aria-label="Kinds"'); expect(m).toContain('class="seg"');
    expect((m.match(/role="tab"/g) || []).length).toBe(3);
    expect((m.match(/tabindex="0"/g) || []).length).toBe(1); expect((m.match(/tabindex="-1"/g) || []).length).toBe(2);
    expect(m).toMatch(/aria-selected="true"[^>]*class="on"|class="on"[^>]*aria-selected="true"/); expect(m).toContain('<span class="seg-t">Two</span>');
  });
  it("Tabs underline variant uses .tabs and plain labels", () => {
    const m = r(h(Tabs, { items, value: "a", onChange: () => {} }));
    expect(m).toContain('class="tabs"'); expect(m).toContain(">One</button>");
  });
  it("Banner carries its tone and the role the caller chose; action goes in its own slot", () => {
    const m = r(h(Banner, { tone: "warn", role: "alert", action: h("button", null, "Got it"), children: "Careful" }));
    expect(m).toContain("ui-banner--warn"); expect(m).toContain('role="alert"'); expect(m).toContain("ui-banner__body"); expect(m).toContain("ui-banner__action");
    expect(r(h(Banner, { role: "status", children: "Hi" }))).not.toContain("ui-banner__body");
  });
  it("Toast announces errors at once and successes politely, and renders nothing without a message", () => {
    expect(r(h(Toast, { msg: { text: "Saved" } }))).toContain('role="status"');
    const e = r(h(Toast, { msg: { text: "Failed", err: true } })); expect(e).toContain('role="alert"'); expect(e).toContain("toast err");
    expect(r(h(Toast, { msg: null }))).toBe("");
  });
  it("EmptyRow spans the table and picks empty or loading", () => {
    expect(r(h(EmptyRow, { colSpan: 3, children: "Nothing yet." }))).toBe(`<tr><td colSpan="3"><div class="ui-empty muted">Nothing yet.</div></td></tr>`);
    expect(r(h(EmptyRow, { colSpan: 3, loading: true, children: "Loading…" }))).toContain(`role="status"`);
  });
  it("EmptyState and Loading render the canonical markup", () => {
    expect(r(h(EmptyState, { as: "li", children: "No themes yet." }))).toContain('<li class="ui-empty muted">No themes yet.</li>');
    const l = r(h(Loading, {})); expect(l).toContain('role="status"'); expect(l).toContain("Loading…");
    expect(r(h(Loading, { children: "Loading from Ghost…" }))).toContain("Loading from Ghost…");
  });
});
