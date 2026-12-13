// キーボードの操作：Space で掘る、+ / − で地図を拡大・縮小する。
// どのキーで何をするかは純粋な関数（keyAction）にして、つなぐ側（hud.svelte.ts）はそれに従うだけにする。

export type KeyAction = "dig" | "zoomIn" | "zoomOut";

/** keyAction が見るキーの押し方（KeyboardEvent の一部）。 */
export interface KeyLike {
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** キーを押したときにフォーカスがある場所。 */
export interface FocusLike {
  /** 要素の名前（大文字。"BUTTON" など）。フォーカスが無ければ "BODY"。 */
  tag: string;
  /** 文字を打てる場所（contenteditable）か。 */
  editable: boolean;
  /** ダイアログの中か。 */
  inDialog: boolean;
}

/** Space を押すとそれ自体が動く（ボタンを押す・文字を打つ・選ぶ）要素。 */
const OWN_SPACE = new Set(["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT", "SUMMARY", "LABEL"]);
/** + と − を文字として打つ要素。 */
const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * キーの押し方から、HUD がする操作（しないなら null）。
 * - 押しっぱなしの繰り返しは数えない（1回押して1回掘る。クリックと同じ）
 * - Ctrl・⌘・Alt つきはブラウザの操作（Ctrl＋＋ の拡大など）なので触らない
 * - ボタンなどにフォーカスがあるときの Space はそのボタンのもの。文字を打つ場所の + − も
 * - ダイアログが開いているあいだは何もしない
 */
export function keyAction(e: KeyLike, focus: FocusLike): KeyAction | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (focus.inDialog || focus.editable) return null;
  if (e.key === " " || e.key === "Spacebar") return OWN_SPACE.has(focus.tag) ? null : "dig";
  if (TYPING.has(focus.tag)) return null;
  if (e.key === "+" || e.key === "=") return "zoomIn";
  if (e.key === "-" || e.key === "_") return "zoomOut";
  return null;
}

/** document.activeElement から FocusLike を作る。 */
export function focusOf(el: Element | null): FocusLike {
  if (!el) return { tag: "BODY", editable: false, inDialog: false };
  return {
    tag: el.tagName.toUpperCase(),
    editable: el instanceof HTMLElement && el.isContentEditable,
    inDialog: !!el.closest("[role=dialog], [role=alertdialog], .hud-dialog-backdrop"),
  };
}

/**
 * タブの並び（role=tablist）の矢印キー：←→ で隣、Home / End で端へ（端からは反対の端へ回る）。
 * 動かないキーなら null。
 */
export function tabKey<T>(tabs: readonly T[], current: T, key: string): T | null {
  const n = tabs.length;
  if (n === 0) return null;
  const i = Math.max(0, tabs.indexOf(current));
  if (key === "ArrowRight") return tabs[(i + 1) % n]!;
  if (key === "ArrowLeft") return tabs[(i - 1 + n) % n]!;
  if (key === "Home") return tabs[0]!;
  if (key === "End") return tabs[n - 1]!;
  return null;
}
