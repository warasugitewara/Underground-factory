import { describe, expect, it } from "vite-plus/test";
import { CONTENT, byId } from ".";

describe("byId", () => {
  it("finds every definition, like find", () => {
    for (const m of CONTENT.machines) expect(byId(CONTENT.machines, m.id)).toBe(m);
    for (const l of CONTENT.layers) expect(byId(CONTENT.layers, l.id)).toBe(l);
    expect(byId(CONTENT.machines, "nothing")).toBeUndefined();
    // 表は Map なので、オブジェクトの組み込みの名前も「無い」
    expect(byId(CONTENT.machines, "constructor")).toBeUndefined();
  });

  it("returns the first of two with the same id", () => {
    const list = [
      { id: "a", n: 1 },
      { id: "a", n: 2 },
    ];
    expect(byId(list, "a")?.n).toBe(1);
  });

  it("sees a definition added after the first lookup", () => {
    const list = [{ id: "a" }];
    expect(byId(list, "b")).toBeUndefined();
    list.push({ id: "b" });
    expect(byId(list, "b")).toBe(list[1]);
  });
});
