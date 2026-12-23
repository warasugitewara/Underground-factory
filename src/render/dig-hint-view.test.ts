import { describe, expect, it, vi } from "vite-plus/test";
import { t } from "../content";

// 文字の絵は描かない：大きさの決まった代わりに差し替える
vi.mock("./scene-terrain", () => ({
  label: (text: string) => ({
    text,
    visible: true,
    alpha: 1,
    width: 200,
    height: 24,
    anchor: { set() {} },
    position: {
      x: 0,
      y: 0,
      set(x: number, y: number) {
        Object.assign(this, { x, y });
      },
    },
  }),
}));
const { DigHintView } = await import("./dig-hint-view");

const VIEW_W = 800;

describe("DigHintView", () => {
  it("まだ掘っていなければ、掘削面の上に出す。文言は端末に合わせ、一度掘ると消える", () => {
    const hint = new DigHintView();
    expect(hint.view.visible).toBe(false);
    hint.update(0, false, { x: 300.4, y: 500.4 }, VIEW_W, 0);
    expect(hint.view.visible).toBe(true);
    expect(hint.view.text).toBe(t("map.digHint.click"));
    expect(hint.view.position).toMatchObject({ x: 300, y: 492 });
    hint.update(0, true, { x: 300, y: 500 }, VIEW_W, 0);
    expect(hint.text).toBe(t("map.digHint.tap"));
    hint.update(1, true, { x: 300, y: 500 }, VIEW_W, 0);
    expect(hint.text).toBeNull();
    expect(hint.view.visible).toBe(false);
  });
  it("左右の端では画面の中に収める", () => {
    const hint = new DigHintView();
    hint.update(0, false, { x: 10, y: 500 }, VIEW_W, 0);
    expect(hint.view.position.x).toBe(108); // 幅の半分 100 ＋ 余白 8
    hint.update(0, false, { x: 795, y: 500 }, VIEW_W, 0);
    expect(hint.view.position.x).toBe(VIEW_W - 108);
  });
  it("掘削面が画面の上へ外れて、案内の入る高さが無ければ隠す（文言は残る）", () => {
    const hint = new DigHintView();
    hint.update(0, false, { x: 300, y: 32 }, VIEW_W, 0);
    expect(hint.view.visible).toBe(true);
    hint.update(0, false, { x: 300, y: 31 }, VIEW_W, 0);
    expect(hint.view.visible).toBe(false);
    expect(hint.text).toBe(t("map.digHint.click"));
  });
});
