// 前の住所（GitHub Pages）から新しい住所へセーブを持って来る口。
// 前の住所の「引っ越しました」のページ（deploy/github-pages-moved/moved.js）が、
// localStorage のセーブ（封筒の JSON そのもの）を UTF-8 → base64url（= なし）にして
// `新しい住所#ugf-import=<それ>` へ送ってくる。# の後ろはサーバーに送られない。
//
// ここでは URL から文字列を取り出すだけ。中身の検証は、ふだんの「セーブを読み込む」と同じ importText に任せる。

/** URL の # の後ろの決まった書き出し。moved.js の handoffUrl と同じ。 */
export const HANDOFF_PREFIX = "#ugf-import=";

export type HandoffRead =
  /** #ugf-import= が無い。 */
  | { kind: "none" }
  /** 取り出せた（セーブとして読めるかはまだ確かめていない）。 */
  | { kind: "text"; text: string }
  /** #ugf-import= はあるが、base64url として読めない（途中で切れた・書き換わった）。 */
  | { kind: "broken" };

/** base64url（- と _、= なし）を UTF-8 の文字列に戻す。読めなければ例外。 */
export function fromBase64Url(s: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("not base64url");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** location.hash から持って来たセーブを取り出す。 */
export function readHandoff(hash: string): HandoffRead {
  if (!hash.startsWith(HANDOFF_PREFIX)) return { kind: "none" };
  try {
    const text = fromBase64Url(hash.slice(HANDOFF_PREFIX.length));
    return text.trim() ? { kind: "text", text } : { kind: "broken" };
  } catch {
    return { kind: "broken" };
  }
}

/** history.replaceState のある窓（テストでは偽物を渡す）。 */
export interface HandoffWindow {
  location: { hash: string; pathname: string; search: string };
  history: { replaceState(data: unknown, unused: string, url: string): void };
}

/**
 * 起動のときに一度だけ呼ぶ：#ugf-import= があれば取り出し、すぐ URL から消す
 * （ブックマーク・共有・再読み込みにセーブを残さない）。無ければ URL には触らない。
 */
export function takeHandoff(win: HandoffWindow): HandoffRead {
  const r = readHandoff(win.location.hash);
  if (r.kind !== "none") {
    try {
      win.history.replaceState(null, "", win.location.pathname + win.location.search);
    } catch {
      // 消せなくても読み込みは続ける
    }
  }
  return r;
}
