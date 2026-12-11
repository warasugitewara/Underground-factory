import type { GameState } from "../core/types";
import { decode, encode, type DecodeResult } from "./serialize";

const pad = (n: number) => String(n).padStart(2, "0");

export function exportFileName(now: number): string {
  const d = new Date(now);
  return `underground-factory-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function toShareText(s: GameState, now: number): string {
  return toBase64(encode(s, now));
}

export function importText(text: string): DecodeResult {
  const t = text.trim();
  if (t.startsWith("{")) return decode(t);
  try {
    return decode(fromBase64(t.replace(/\s+/g, "")));
  } catch {
    return { ok: false, reason: "parse" };
  }
}

/** 状態をセーブのファイル（.json）として保存させる（書き出し。ブラウザでだけ使う）。 */
export function downloadSaveFile(state: GameState): void {
  const now = Date.now();
  const blob = new Blob([encode(state, now)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportFileName(now);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
