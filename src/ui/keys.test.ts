import { describe, it, expect } from "vite-plus/test";
import { keyAction, tabKey, type FocusLike, type KeyLike } from "./keys";

const key = (k: string, more: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...more,
});
const on = (tag: string, more: Partial<FocusLike> = {}): FocusLike => ({
  tag,
  editable: false,
  inDialog: false,
  ...more,
});

describe("keyAction", () => {
  it("digs with Space when nothing that uses Space has the focus", () => {
    expect(keyAction(key(" "), on("BODY"))).toBe("dig");
    expect(keyAction(key(" "), on("CANVAS"))).toBe("dig");
    expect(keyAction(key(" "), on("DIV"))).toBe("dig");
  });

  it("leaves Space to buttons, links, fields and summaries (pressing them stays theirs)", () => {
    for (const tag of ["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT", "SUMMARY"]) {
      expect(keyAction(key(" "), on(tag))).toBeNull();
    }
    expect(keyAction(key(" "), on("DIV", { editable: true }))).toBeNull();
  });

  it("digs once per press: a held key's repeats do not dig", () => {
    expect(keyAction(key(" ", { repeat: true }), on("BODY"))).toBeNull();
  });

  it("zooms with + and − (also = and _ on the same keys), even with a button focused", () => {
    expect(keyAction(key("+"), on("BODY"))).toBe("zoomIn");
    expect(keyAction(key("="), on("BUTTON"))).toBe("zoomIn");
    expect(keyAction(key("-"), on("BODY"))).toBe("zoomOut");
    expect(keyAction(key("_"), on("BODY"))).toBe("zoomOut");
    expect(keyAction(key("+"), on("TEXTAREA"))).toBeNull();
  });

  it("leaves browser shortcuts and dialogs alone", () => {
    expect(keyAction(key("+", { ctrlKey: true }), on("BODY"))).toBeNull();
    expect(keyAction(key("-", { metaKey: true }), on("BODY"))).toBeNull();
    expect(keyAction(key(" ", { altKey: true }), on("BODY"))).toBeNull();
    expect(keyAction(key(" "), on("BODY", { inDialog: true }))).toBeNull();
    expect(keyAction(key("a"), on("BODY"))).toBeNull();
  });
});

describe("tabKey", () => {
  const tabs = ["machines", "effects", "cat"] as const;
  it("moves to the next and previous tab and wraps at the ends", () => {
    expect(tabKey(tabs, "machines", "ArrowRight")).toBe("effects");
    expect(tabKey(tabs, "cat", "ArrowRight")).toBe("machines");
    expect(tabKey(tabs, "machines", "ArrowLeft")).toBe("cat");
    expect(tabKey(tabs, "effects", "Home")).toBe("machines");
    expect(tabKey(tabs, "effects", "End")).toBe("cat");
    expect(tabKey(tabs, "effects", "Enter")).toBeNull();
  });
});
