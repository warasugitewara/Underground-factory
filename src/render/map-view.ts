import type { FeverKind, GameState } from "../core/types";
import type { Camera } from "./camera";

/** 仮の型。コントローラが core/rates・core/actions の実型に差し替える。 */
export type RatesLike = unknown;
export type ClickResultLike = unknown;

export interface MapView {
  camera(): Camera;
  jumpToDepth(depth: number): void;
  jumpToFrontier(): void;
  zoomBy(f: number): void;
  onCameraChange(cb: (cam: Camera, view: { w: number; h: number }) => void): () => void;
  destroy(): void;
}
export interface GameLike {
  state: GameState;
  rates(): RatesLike;
  click(): ClickResultLike;
  claimFever(): FeverKind | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(ev: string, cb: (...a: any[]) => void): () => void;
}
