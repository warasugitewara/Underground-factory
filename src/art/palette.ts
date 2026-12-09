// 全スプライト共通のパレット（1文字キー）。'.' は透明なので使わない。
export const PALETTE: Record<string, string> = {
  k: "#120e09", // outline
  // metal
  M: "#a8adb8",
  m: "#70757f",
  n: "#474a53",
  // wood
  W: "#b9814a",
  w: "#8a5a30",
  v: "#5a3a1e",
  // stone
  S: "#a39c8c",
  s: "#7a7468",
  q: "#4f4a42",
  // amber lamp light
  A: "#ffd98a",
  a: "#f2a33a",
  b: "#b8701f",
  // fire / furnace
  F: "#ffb066",
  f: "#e0643a",
  g: "#9a3a1e",
  // power teal
  T: "#a6f2ea",
  t: "#4cc9c0",
  u: "#2a7a78",
  // cat
  C: "#e6b074",
  c: "#c98b4f",
  d: "#8f5a2c",
  p: "#e89a9a",
  e: "#1d140b",
  h: "#efe6d8",
  // ore (tintOre が差し替える 3 色)
  Y: "#e29a5f",
  y: "#c2703d",
  z: "#7e4426",
  // misc
  R: "#d8453a",
  r: "#8c2a24",
  L: "#6cb4d6",
  l: "#2f5a73",
  X: "#b79cff",
  x: "#6c5aa8",
  B: "#8a4030",
  D: "#5e2a20",
};
export const OUTLINE = "k";
export const ORE_KEYS = { light: "Y", mid: "y", dark: "z" } as const;
