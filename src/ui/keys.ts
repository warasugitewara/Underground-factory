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
  /** マウスや指で押したときにフォーカスが移ったボタンか（キーボードで移ったものではない）。 */
  byPointer?: boolean;
}

/** Space を押すとそれ自体が動く（ボタンを押す・文字を打つ・選ぶ）要素。 */
const OWN_SPACE = new Set(["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT", "SUMMARY", "LABEL"]);
/** マウスで押してフォーカスが残っただけなら、Space を掘るほうに回す要素（文字を打つ所と、移動するリンクは除く）。 */
const PRESSABLE = new Set(["BUTTON", "SUMMARY", "LABEL"]);
/** + と − を文字として打つ要素。 */
const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * キーの押し方から、HUD がする操作（しないなら null）。
 * - 押しっぱなしの繰り返しは数えない（1回押して1回掘る。クリックと同じ）
 * - Ctrl・⌘・Alt つきはブラウザの操作（Ctrl＋＋ の拡大など）なので触らない
 * - ボタンなどにフォーカスがあるときの Space はそのボタンのもの。文字を打つ場所の + − も
 *   ただし、マウスで押したボタンにフォーカスが残っているだけなら Space は掘る（押し直さない）。
 *   キーボード（Tab）でボタンに来たときは、これまでどおりボタンのもの
 * - ダイアログが開いているあいだは何もしない
 */
export function keyAction(e: KeyLike, focus: FocusLike): KeyAction | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (focus.inDialog || focus.editable) return null;
  if (e.key === " " || e.key === "Spacebar") {
    if (focus.byPointer && PRESSABLE.has(focus.tag)) return "dig";
    return OWN_SPACE.has(focus.tag) ? null : "dig";
  }
  if (TYPING.has(focus.tag)) return null;
  if (e.key === "+" || e.key === "=") return "zoomIn";
  if (e.key === "-" || e.key === "_") return "zoomOut";
  return null;
}

/** ダイアログの中とみなす場所。 */
const DIALOG_SELECTOR = "[role=dialog], [role=alertdialog], .hud-dialog-backdrop";
/** 開いているあいだは、フォーカスがどこにあっても（body でも）ダイアログの中とみなすもの。 */
const MODAL_SELECTOR = '[aria-modal="true"]';

/**
 * document.activeElement から FocusLike を作る。フォーカスが body にあっても、aria-modal の
 * ダイアログが開いていれば「ダイアログの中」（後ろで掘ったり拡大したりしない）。
 * root はモーダルを探す場所（既定は document）。pressed は最後にマウスや指で押した要素
 * （それにフォーカスが残っていれば byPointer）。
 */
export function focusOf(
  el: Element | null,
  root: Pick<ParentNode, "querySelector"> | null = globalThis.document ?? null,
  pressed: Element | null = null,
): FocusLike {
  const modal = typeof root?.querySelector === "function" && !!root.querySelector(MODAL_SELECTOR);
  if (!el) return { tag: "BODY", editable: false, inDialog: modal };
  return {
    byPointer: pressed !== null && pressed === el,
    tag: el.tagName.toUpperCase(),
    editable:
      typeof HTMLElement !== "undefined" && el instanceof HTMLElement && el.isContentEditable,
    inDialog: modal || !!el.closest(DIALOG_SELECTOR),
  };
}

/** tabKey が見るキーの押し方（KeyboardEvent の一部）。 */
export interface TabKeyLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * タブの並び（role=tablist）の矢印キー：←→ で隣、Home / End で端へ（端からは反対の端へ回る）。
 * 動かないキーなら null。onTab はキーを受けたのがタブ（role=tab）か：並びの中のほかのボタン
 * （スマホのシートを閉じる ▾）では動かさない。Alt・Ctrl・⌘・Shift つきはブラウザの操作
 * （Alt＋← で戻る、⌘＋← など）なので触らない。
 */
export function tabKey<T>(tabs: readonly T[], current: T, e: TabKeyLike, onTab: boolean): T | null {
  if (!onTab || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const key = e.key;
  const n = tabs.length;
  if (n === 0) return null;
  const i = Math.max(0, tabs.indexOf(current));
  if (key === "ArrowRight") return tabs[(i + 1) % n]!;
  if (key === "ArrowLeft") return tabs[(i - 1 + n) % n]!;
  if (key === "Home") return tabs[0]!;
  if (key === "End") return tabs[n - 1]!;
  return null;
}

/**
 * タブの並びで Tab キーで止まるタブ（tabindex=0）：開いているタブ。それが並びに無ければ
 * （出す条件が変わった直後など）いちばん前のタブ。どれか1つは必ず止まれるようにする。
 */
export function rovingTab<T>(tabs: readonly T[], current: T): T | undefined {
  return tabs.includes(current) ? current : tabs[0];
}
