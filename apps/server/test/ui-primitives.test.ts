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
