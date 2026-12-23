// キーボードの受け口：document のキーを聞き、keys.ts の決めた操作（掘る・拡大・縮小）を頼む。
// ボタンや入力欄・ダイアログのキーは横取りしない（そのきまりは keys.ts）。
import { focusOf, keyAction, type KeyAction } from "./keys";

/** フォーカスを動かす・ボタンを押すキー（押したら、いまのフォーカスはキーボードのもの）。 */
const MOVES_FOCUS = new Set([
  "Tab",
  "Enter",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
]);

/** 聞きはじめ、やめる関数を返す。document の無いところ（テスト）では何もしない。 */
export function listenKeys(run: (action: KeyAction) => void): () => void {
  if (typeof document === "undefined" || typeof document.addEventListener !== "function") {
    return () => {};
  }
  // いまのフォーカスがマウスや指の操作のあとか（キーボードで動かしたあとなら false）。
  // マウスで押したボタンや、マウスで閉じたダイアログから戻ったボタンにフォーカスが残っているだけなら、
  // Space は掘る（押し直さない）。Tab や矢印でボタンに来たときは、Space はボタンのもの
  let viaPointer = false;
  const onPress = () => {
    viaPointer = true;
  };
  const onKey = (e: KeyboardEvent) => {
    if (MOVES_FOCUS.has(e.key)) viaPointer = false;
    const focus = focusOf(document.activeElement, document, viaPointer);
    const action = keyAction(e, focus);
    if (!action) return;
    e.preventDefault();
    // 押したボタンからフォーカスを外す：離したとき（keyup）にボタンが押されないように
    if (action === "dig" && focus.byPointer) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
    run(action);
  };
  document.addEventListener("pointerdown", onPress, true);
  document.addEventListener("keydown", onKey);
  return () => {
    document.removeEventListener("pointerdown", onPress, true);
    document.removeEventListener("keydown", onKey);
  };
}
