import { describe, expect, it, vi } from "vite-plus/test";
import { CONTENT, t } from "../content";
import type { ClickResult } from "../core/actions";
import { formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import type { FeverClaim } from "../core/types";
import { MapTargets } from "./map-targets";
import { layoutWorld, SURFACE_SPOTS } from "./world";

type Pt = { x: number; y: number };

const CLAIM: FeverClaim = { kind: "frenzy", combo: 1, comboUp: false };

/** 絵の部品の代わりを渡す。画面の点と世界の点は同じ（カメラは動かさない）。 */
function setup() {
  const state = newGame(0);
  state.depth = 300;
  state.machines.push({ id: 7, type: "drill", layer: "topsoil", slot: 0 });
  state.nextMachineId = 8;
  const layout = layoutWorld(state, CONTENT);
  const f = layout.digFace;
  const at = {
    /** 掘削面の中（中央からずらす）。 */
    face: { x: f.x + 20, y: f.y + 70 },
    machine: { x: layout.slots.get(7)!.x + 5, y: layout.slots.get(7)!.y + 5 },
    house: { x: SURFACE_SPOTS.catHouse.x + 5, y: SURFACE_SPOTS.catHouse.y + 5 },
    nothing: { x: layout.width - 1, y: 500 },
  };
  /** いま押せるものとして出ている、鉱脈・ワーム・猫。 */
  const on = { vein: false, worm: false, cat: false, still: false };
  const spot = { x: 50, y: 60 };
  const worm = { id: 3, x: 70, y: 80, golden: false };

  const log: string[] = [];
  const clicks = new Set<(r: ClickResult) => void>();
  const game = {
    state,
    rates: vi.fn(),
    click: vi.fn(() => {
      const r: ClickResult = { money: 12, meters: 1, newLayers: [] };
      clicks.forEach((cb) => cb(r));
      return r;
    }),
    claimFever: vi.fn((): FeverClaim | null => CLAIM),
    petCat: vi.fn(() => false),
    popWorm: vi.fn((_id: number): { money: number; golden: boolean } | null => ({
      money: 345,
      golden: false,
    })),
    on: vi.fn((_ev: "click", cb: (r: ClickResult) => void) => {
      clicks.add(cb);
      return () => clicks.delete(cb);
    }),
  };
  const pet = vi.fn((): "pet" | "hiss" | "ignored" => "pet");
  const fx = {
    float: (text: string, p: Pt) => log.push(`float ${text} ${p.x},${p.y}`),
    ring: (p: Pt) => log.push(`ring ${p.x},${p.y}`),
    chipsAt: (p: Pt) => log.push(`chips ${p.x},${p.y}`),
  };
  const setHover = vi.fn();
  const canvas = { style: { cursor: "" }, dataset: {} as Record<string, string> };
  const targets = new MapTargets({
    game,
    content: CONTENT,
    canvas: canvas as unknown as HTMLCanvasElement,
    camera: { toWorld: (p) => ({ ...p }) },
    layout: () => layout,
    still: () => on.still,
    terrain: { setHover, strike: () => log.push("strike") },
    machines: { setFocus: (id) => log.push(`focus ${id}`) },
    fever: { hit: () => (on.vein ? spot : null) },
    worms: { hit: () => (on.worm ? worm : null) },
    cat: { hit: () => on.cat, pet, head: () => ({ x: 90, y: 100 }) },
    fx,
  });
  targets.onMachineHover((h) => log.push(`card ${h?.id ?? "-"}`));
  targets.onOpenHouse(() => log.push("house"));
  /** f のあいだに起きたこと。 */
  const during = (run: () => void) => {
    log.length = 0;
    run();
    return [...log];
  };
  return { targets, at, on, game, pet, canvas, setHover, during };
}
const gain = (n: number) => t("map.gain", { money: formatJa(n) });

describe("MapTargets：押せるものの順番", () => {
  it("重なっていれば鉱脈・ワーム・猫・猫小屋の順。どれも無ければ掘削面、機械", () => {
    const { targets, at, on, during } = setup();
    Object.assign(on, { vein: true, worm: true, cat: true });
    const tap = (p: Pt) => during(() => targets.tap(p));
    expect(tap(at.house)).toEqual([`float ${t("fever.frenzy")} 50,60`]);
    on.vein = false;
    expect(tap(at.house)).toEqual([`float ${gain(345)} 70,80`, "chips 70,80"]);
    on.worm = false;
    expect(tap(at.house)).toEqual([]); // なでただけ（ハートは猫の絵のほう）
    on.cat = false;
    expect(tap(at.house)).toEqual(["house"]);
    expect(tap(at.face)).toEqual([
      "strike",
      `float ${gain(12)} ${at.face.x},${at.face.y}`,
      `chips ${at.face.x},${at.face.y}`,
    ]);
    expect(tap(at.machine)).toEqual(["focus 7", "card 7"]);
    expect(tap(at.nothing)).toEqual(["focus null", "card -"]);
    expect(tap(at.nothing)).toEqual([]);
  });
  it("カーソルの形は、押して何か起きるところと同じ", () => {
    const { targets, at, on, canvas } = setup();
    const cursor = (p: Pt | null, dragging = false) => {
      targets.hover(p, dragging);
      return canvas.style.cursor;
    };
    for (const p of [at.house, at.face]) expect(cursor(p)).toBe("pointer");
    for (const key of ["vein", "worm", "cat"] as const) {
      on[key] = true;
      expect(cursor(at.machine)).toBe("pointer");
      on[key] = false;
    }
    expect(cursor(at.machine)).toBe("help");
    expect(cursor(at.machine, true)).toBe("grabbing");
    expect(cursor(at.nothing)).toBe("grab");
    expect(cursor(null)).toBe("grab");
    expect(cursor(null, true)).toBe("grabbing");
  });
  it("掘削面の枠は、上にワームが重なっていても光る", () => {
    const { targets, at, on, setHover } = setup();
    on.worm = true;
    targets.hover(at.face, false);
    targets.hover(at.machine, false);
    targets.hover(null, false);
    expect(setHover.mock.calls).toEqual([[true], [false], [false]]);
  });
});

describe("MapTargets：機械の説明", () => {
  it("合わせると出て、離れる・ドラッグ・マップが動くと 1 度だけ消える", () => {
    const { targets, at, during } = setup();
    const show = ["focus 7", "card 7"];
    const hide = ["focus null", "card -"];
    expect(during(() => targets.hideCard())).toEqual([]);
    expect(during(() => targets.hover(at.machine, false))).toEqual(show);
    expect(during(() => targets.hover(null, false))).toEqual(hide);
    targets.hover(at.machine, false);
    expect(during(() => targets.hover(at.machine, true))).toEqual(hide);
    targets.hover(at.machine, false);
    expect(during(() => targets.hideCard())).toEqual(hide);
    expect(during(() => targets.hideCard())).toEqual([]);
  });
  it("説明には機械の種類・置き場・ティア・工程と、出す位置が入る", () => {
    const { targets, at } = setup();
    const seen = vi.fn();
    const stop = targets.onMachineHover(seen);
    targets.tap(at.machine);
    expect(seen).toHaveBeenCalledWith({
      id: 7,
      type: "drill",
      layer: "topsoil",
      tier: 1,
      stage: "mine",
      screen: at.machine,
    });
    stop();
    targets.tap(at.nothing);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("MapTargets：演出", () => {
  it("HUD から掘ったときは掘削面の中ほどから、自分のタップは押した場所から 1 度だけ数字を出す", () => {
    const { targets, at, game, during } = setup();
    const f = layoutWorld(game.state, CONTENT).digFace;
    const fromHud = ["strike", `float ${gain(12)} ${f.x + f.w / 2},${f.y + f.h / 3}`];
    expect(during(() => game.click())).toEqual(fromHud);
    targets.tap(at.face);
    expect(during(() => game.click())).toEqual(fromHud);
    targets.destroy();
    expect(during(() => game.click())).toEqual([]);
  });
  it("コンボがのびたら大きな文字と光の輪。動きを減らす設定では文字だけ", () => {
    const { targets, at, on, game, during } = setup();
    on.vein = true;
    game.claimFever.mockReturnValue({ ...CLAIM, combo: 4, comboUp: true });
    const texts = [`float ${t("fever.frenzy")} 50,60`, `float ${t("fx.combo", { n: 4 })} 50,32`];
    const tap = () => during(() => targets.tap(at.nothing));
    expect(tap()).toEqual([...texts, "ring 50,60", "chips 50,60"]);
    on.still = true;
    expect(tap()).toEqual(texts);
    game.claimFever.mockReturnValue(null);
    expect(tap()).toEqual([]);
  });
  it("猫：なでた・怒った・ごきげんになった回数を属性に残す", () => {
    const { targets, at, on, game, pet, canvas, during } = setup();
    on.cat = true;
    const tap = () => during(() => targets.tap(at.nothing));
    expect(tap()).toEqual([]);
    game.petCat.mockReturnValue(true);
    expect(tap()).toEqual([`float ${t("fever.cat")} 90,100`, "ring 90,100", "chips 90,100"]);
    on.still = true;
    expect(tap()).toEqual([`float ${t("fever.cat")} 90,100`]);
    pet.mockReturnValue("hiss");
    expect(tap()).toEqual([`float ${t("map.cat.hiss")} 90,100`]);
    pet.mockReturnValue("ignored");
    game.petCat.mockClear();
    expect(tap()).toEqual([]);
    expect(game.petCat).not.toHaveBeenCalled(); // 威嚇のあいだは、ごきげんにもならない
    expect(canvas.dataset).toEqual({ catPets: "5", catHisses: "1", catFevers: "2" });
  });
  it("ワーム：id を渡して倒し、もういなければ何も出さない", () => {
    const { targets, at, on, game, during } = setup();
    Object.assign(on, { worm: true, still: true });
    const tap = () => during(() => targets.tap(at.nothing));
    expect(tap()).toEqual([`float ${gain(345)} 70,80`]);
    expect(game.popWorm).toHaveBeenCalledWith(3);
    game.popWorm.mockReturnValue(null);
    expect(tap()).toEqual([]);
  });
});
