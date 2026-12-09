import type { Stage } from "../content/types";
import type { ClickResult } from "../core/actions";
import type { Rates } from "../core/rates";
import type { FeverKind, GameState } from "../core/types";
import type { Camera } from "./camera";

/** マップ上でカーソルを合わせた（タップした）機械。screen は画面（マップの canvas）座標。 */
export interface MachineHover {
  id: number;
  type: string;
  layer: string;
  stage: Stage;
  screen: { x: number; y: number };
}

export interface MapView {
  camera(): Camera;
  jumpToDepth(depth: number): void;
  jumpToFrontier(): void;
  zoomBy(f: number): void;
  onCameraChange(cb: (cam: Camera, view: { w: number; h: number }) => void): () => void;
  /** 画面の右で HUD に隠れる幅（画面 px）。世界の右端をその手前まで動かせるようにする。 */
  setInsetRight(px: number): void;
  /** 機械の上にカーソルが来た／機械をタップした（null：離れた・ほかをタップ・マップを動かした）。 */
  onMachineHover(cb: (info: MachineHover | null) => void): () => void;
  destroy(): void;
}
export interface GameLike {
  state: GameState;
  rates(): Rates;
  click(): ClickResult;
  claimFever(): FeverKind | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(ev: string, cb: (...a: any[]) => void): () => void;
}
