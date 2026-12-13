import { describe, expect, it } from "vite-plus/test";
import { PICK_IDLE_S, pickFrame } from "./scene-logic";
import { puffAt, workerAt, workshopStage } from "./surface-logic";
import { SURFACE_GRID, SURFACE_SPOTS, SURFACE_WORKSHOP, WORLD_W } from "./world";

describe("掘削面のつるはし", () => {
  it("押した直後は振り下ろして岩に当てる", () => {
    expect(pickFrame(10.01, 10)).toBe(1);
    expect(pickFrame(10.1, 10)).toBe(2);
    // 動きを減らす設定でも、押したときは振る
    expect(pickFrame(10.1, 10, true)).toBe(2);
  });
  it("押していなければ、ときどき一度だけ振る", () => {
    const seen = new Set<number>();
    for (let t = 0; t < PICK_IDLE_S; t += 0.01) seen.add(pickFrame(t, -100));
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2]);
    // ほとんどの時間は振り上げたまま
    let up = 0;
    for (let t = 0; t < PICK_IDLE_S; t += 0.01) if (pickFrame(t, -100) === 0) up++;
    expect(up / (PICK_IDLE_S / 0.01)).toBeGreaterThan(0.8);
  });
  it("動きを減らす設定では、押していなければ振らない", () => {
    for (let t = 0; t < PICK_IDLE_S * 2; t += 0.05) expect(pickFrame(t, -100, true)).toBe(0);
  });
});

describe("地上の作業員", () => {
  const r = { x0: 100, x1: 200, speed: 20, pause: 1, phase: 0 };
  it("袋を背負って x0 → x1、手ぶらで戻る", () => {
    expect(workerAt(r, 0)).toMatchObject({ x: 100, right: true, carry: true });
    expect(workerAt(r, 2.5)).toMatchObject({ x: 150, right: true, carry: true });
    expect(workerAt(r, 5.5)).toMatchObject({ x: 200, carry: false });
    expect(workerAt(r, 8.5)).toMatchObject({ x: 150, right: false, carry: false });
    expect(workerAt(r, 11.5)).toMatchObject({ x: 100, right: true, carry: false });
  });
  it("道の外へは出ない（時間がいくら進んでも）", () => {
    for (let t = -50; t < 500; t += 0.37) {
      const p = workerAt(r, t);
      expect(p.x).toBeGreaterThanOrEqual(100);
      expect(p.x).toBeLessThanOrEqual(200);
    }
  });
  it("歩くと足が入れ替わる", () => {
    const steps = new Set<number>();
    for (let t = 0; t < 5; t += 0.05) steps.add(workerAt(r, t).step);
    expect(steps.size).toBe(2);
  });
});

describe("煙", () => {
  it("出たあと上へ上がって広がり、最後は消える", () => {
    const a = puffAt(0.1, 0);
    const b = puffAt(0.9, 0);
    expect(b.dy).toBeLessThan(a.dy);
    expect(b.scale).toBeGreaterThan(a.scale);
    expect(puffAt(0, 0).alpha).toBe(0);
    expect(puffAt(1, 0).alpha).toBe(0);
  });
});

describe("地上の工房（I6）", () => {
  it("レベルで建物の段階が変わる（0 は無し）", () => {
    expect([0, 1, 3, 4, 6, 7, 10].map(workshopStage)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
  it("出荷の機械の列と猫小屋のあいだ（世界の中）に建つ", () => {
    const shipEnd = SURFACE_GRID.ship.x + SURFACE_GRID.ship.cols * 48;
    // 出荷の機械（16x16 を 2 倍、枠の真ん中）の右端より右
    expect(SURFACE_WORKSHOP.x).toBeGreaterThanOrEqual(shipEnd - 8);
    expect(SURFACE_WORKSHOP.x).toBeLessThan(SURFACE_SPOTS.catHouse.x);
    expect(SURFACE_WORKSHOP.x + SURFACE_WORKSHOP.w).toBeLessThanOrEqual(WORLD_W);
  });
});
