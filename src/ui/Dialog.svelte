<script lang="ts">
  // 画面をおおって重ねるダイアログの枠：Esc で閉じ、開いたら下部の最初のボタンへフォーカスを移す。
  // 中身（見出し・文・.buttons の中のボタン）は使う側が書く。
  import type { Snippet } from "svelte";

  let {
    role = "dialog",
    labelledby,
    describedby,
    onclose,
    children,
  }: {
    role?: "dialog" | "alertdialog";
    /** 見出し（問いかけるものは、その文）の id。 */
    labelledby: string;
    /** 見出しに続けて読み上げる説明の id。 */
    describedby?: string;
    /** Esc で閉じるとき。渡さなければ Esc では閉じない。 */
    onclose?: () => void;
    children: Snippet;
  } = $props();

  /** 開いたら、下部の最初のボタン（やめる・コピー）へフォーカスを移す。 */
  function focusFirstButton(node: HTMLElement): void {
    const buttons = node.querySelectorAll<HTMLButtonElement>(".buttons button");
    (buttons[0] ?? node.querySelector("button"))?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="hud-dialog-backdrop" onkeydown={(e) => e.key === "Escape" && onclose?.()}>
  <div
    class="hud-dialog"
    {@attach focusFirstButton}
    {role}
    aria-modal="true"
    aria-labelledby={labelledby}
    aria-describedby={describedby}
  >
    {@render children()}
  </div>
</div>
