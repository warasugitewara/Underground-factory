import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { moneyText, nameOf } from "./text";

describe("moneyText", () => {
  it("counts whole G below 100, and shortens like every other number", () => {
    expect(moneyText(0)).toBe("0 G");
    expect(moneyText(15.9)).toBe("15 G");
    expect(moneyText(1500)).toBe("1,500 G");
    expect(moneyText(12_345)).toBe("1.23万 G");
  });
});

describe("nameOf", () => {
  it("gives the name of the definition with that id", () => {
    expect(nameOf(CONTENT.layers, "topsoil")).toBe("表土");
    expect(nameOf(CONTENT.machines, "drill")).toBe("採掘ドリル");
  });
  it("falls back to the id when the list has no such definition", () => {
    expect(nameOf(CONTENT.layers, "no-such-layer")).toBe("no-such-layer");
    expect(nameOf([], "topsoil")).toBe("topsoil");
  });
});
