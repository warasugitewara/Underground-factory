import { describe, it, expect } from "vite-plus/test";
import {
  focusOf,
  keyAction,
  rovingTab,
  tabKey,
  type FocusLike,
  type KeyLike,
  type TabKeyLike,
} from "./keys";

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

  it("digs with Space when a button only kept the focus from a mouse press (keyboard focus stays the button's)", () => {
    for (const tag of ["BUTTON", "SUMMARY", "LABEL"]) {
      expect(keyAction(key(" "), on(tag, { byPointer: true }))).toBe("dig");
      expect(keyAction(key(" "), on(tag, { byPointer: false }))).toBeNull();
    }
    for (const tag of ["A", "INPUT", "TEXTAREA", "SELECT"]) {
      expect(keyAction(key(" "), on(tag, { byPointer: true }))).toBeNull();
    }
    expect(keyAction(key(" "), on("BUTTON", { byPointer: true, inDialog: true }))).toBeNull();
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
  const k = (key: string, more: Partial<TabKeyLike> = {}): TabKeyLike => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...more,
  });
  it("moves to the next and previous tab and wraps at the ends", () => {
    expect(tabKey(tabs, "machines", k("ArrowRight"), true)).toBe("effects");
    expect(tabKey(tabs, "cat", k("ArrowRight"), true)).toBe("machines");
    expect(tabKey(tabs, "machines", k("ArrowLeft"), true)).toBe("cat");
    expect(tabKey(tabs, "effects", k("Home"), true)).toBe("machines");
    expect(tabKey(tabs, "effects", k("End"), true)).toBe("cat");
    expect(tabKey(tabs, "effects", k("Enter"), true)).toBeNull();
  });
  it("leaves keys with Alt, Ctrl, ⌘ or Shift to the browser (Alt+← is back)", () => {
    for (const mod of ["altKey", "ctrlKey", "metaKey", "shiftKey"] as const) {
      for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
        expect(tabKey(tabs, "effects", k(key, { [mod]: true }), true), `${mod}+${key}`).toBeNull();
      }
    }
  });
  it("does nothing when the key comes from something in the tablist that is not a tab", () => {
    // スマホのシートを閉じる ▾ ボタン
    expect(tabKey(tabs, "effects", k("ArrowRight"), false)).toBeNull();
    expect(tabKey(tabs, "effects", k("Home"), false)).toBeNull();
  });
});

describe("rovingTab", () => {
  it("is the open tab, or the first shown tab when the open one is not shown", () => {
    expect(rovingTab(["machines", "effects", "city"], "effects")).toBe("effects");
    expect(rovingTab(["machines", "effects"], "city")).toBe("machines");
    expect(rovingTab([], "city")).toBeUndefined();
  });
});

describe("focusOf", () => {
  /** closest だけを持つ、テスト用の要素。 */
  const el = (tag: string, inDialog = false) =>
    ({ tagName: tag, closest: () => (inDialog ? {} : null) }) as unknown as Element;
  const root = (modal: boolean) => ({ querySelector: () => (modal ? ({} as Element) : null) });

  it("is in a dialog when the focus is inside one", () => {
    expect(focusOf(el("BUTTON", true), root(false)).inDialog).toBe(true);
    expect(focusOf(el("BUTTON"), root(false)).inDialog).toBe(false);
  });
  it("is in a dialog while an aria-modal dialog is open, even with the focus on <body>", () => {
    expect(focusOf(el("BODY"), root(true))).toEqual({
      tag: "BODY",
      editable: false,
      inDialog: true,
      byPointer: false,
    });
    expect(focusOf(null, root(true)).inDialog).toBe(true);
    expect(focusOf(null, root(false)).inDialog).toBe(false);
    // そのときは Space で掘らず、+ − でも拡大しない
    expect(keyAction(key(" "), focusOf(el("BODY"), root(true)))).toBeNull();
    expect(keyAction(key("+"), focusOf(null, root(true)))).toBeNull();
  });
  it("marks the focus as from a mouse press only when it is still on the element that was pressed", () => {
    const button = el("BUTTON");
    expect(focusOf(button, root(false), button).byPointer).toBe(true);
    expect(focusOf(button, root(false), el("BUTTON")).byPointer).toBe(false);
    expect(focusOf(button, root(false)).byPointer).toBe(false);
  });
});
