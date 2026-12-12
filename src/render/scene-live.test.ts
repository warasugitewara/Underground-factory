import { describe, it, expect, vi } from "vite-plus/test";
import type { LayerLive, PowerLive } from "../core/live";

// pixi は描かないので、文字の書き換えを数える軽い代わりに差し替える
const writes = { text: 0, fill: 0, bars: 0 };
vi.mock("pixi.js", () => {
  class Container {
    visible = true;
    children: unknown[] = [];
    addChild(...c: unknown[]) {
      this.children.push(...c);
    }
    destroy() {}
  }
  class Graphics extends Container {
    clear() {
      writes.bars++;
      return this;
    }
    rect() {
      return this;
    }
    fill() {
      return this;
    }
  }
  return { Container, Graphics };
});
vi.mock("./scene-terrain", () => {
  class FakeText {
    visible = true;
    x = 0;
    y = 0;
    width = 40;
    anchor = { set() {} };
    position = { set() {} };
    #text: string;
    style: { fill: number };
    constructor(text: string, fill: number) {
      this.#text = text;
      let current = fill;
      this.style = {
        get fill() {
          return current;
        },
        set fill(v: number) {
          writes.fill++;
          current = v;
        },
      };
    }
    get text() {
      return this.#text;
    }
    set text(v: string) {
      writes.text++;
      this.#text = v;
    }
  }
  return { label: (text: string, _size: number, fill: number) => new FakeText(text, fill) };
});

const { LayerLiveView } = await import("./scene-live");

const layer = (rate: number): LayerLive => ({
  layer: "topsoil",
  stages: {
    mine: { rate, capacity: 10, util: rate / 10, mul: 1, bottleneck: false },
    transport: { rate, capacity: 3, util: 1, mul: 1, bottleneck: true },
  },
  money: 12,
  share: null,
  shipBottleneck: false,
});
const power: PowerLive = { gen: 10, use: 5, efficiency: 1, util: 0.5 };

describe("LayerLiveView rewrites nothing when nothing changed", () => {
  it("the same live objects: no text, colour or bar writes", () => {
    const name = { x: 0, y: 0, width: 50 };
    const v = new LayerLiveView(192, name as never);
    const l = layer(3);
    v.set(l, power);
    expect(v.mineText()).toBe("3.00/秒 ×1.0");
    const after = { ...writes };
    for (let i = 0; i < 10; i++) v.set(l, power);
    expect(writes).toEqual(after);
  });

  it("new objects with the same numbers: bars redrawn once, no text rewritten", () => {
    const v = new LayerLiveView(192, { x: 0, y: 0, width: 50 } as never);
    v.set(layer(3), power);
    const after = { ...writes };
    v.set(layer(3), { ...power });
    expect(writes.text).toBe(after.text);
    expect(writes.fill).toBe(after.fill);
    expect(writes.bars).toBe(after.bars + 1);
    v.set(layer(2), power);
    expect(writes.text).toBeGreaterThan(after.text);
    expect(v.mineText()).toBe("2.00/秒 ×1.0");
  });
});
