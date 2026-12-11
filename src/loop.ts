// ゲームの1本のループ（main.ts）。1つの段（ゲームを進める・自動セーブ・マップを描く）が例外を
// 投げても、ほかの段と次のフレームは止めない（地図の不具合で、ゲームと自動セーブまで止まらないように）。

/** ループの1段：名前（エラーの記録用）と、フレームの時刻 ms を受け取る関数。 */
export type Stage = readonly [name: string, run: (now: number) => void];

/**
 * stages を毎フレーム順に呼ぶ。次のフレームは段を呼ぶ前に予約する。段の例外は onError に渡して続ける。
 * 最初のフレームはすぐに（now() の時刻で）回す。止める関数を返す。
 */
export function startLoop(
  stages: readonly Stage[],
  o: {
    raf: (cb: (now: number) => void) => void;
    onError: (stage: string, err: unknown) => void;
    now: () => number;
  },
): () => void {
  let running = true;
  const frame = (now: number) => {
    if (!running) return;
    o.raf(frame);
    for (const [name, run] of stages) {
      try {
        run(now);
      } catch (err) {
        o.onError(name, err);
      }
    }
  };
  frame(o.now());
  return () => {
    running = false;
  };
}

/** 同じ段のエラーは最初の1回だけ記録する（毎フレーム同じエラーでコンソールを埋めないように）。 */
export function logFirstErrorPerStage(log: (msg: string, err: unknown) => void = console.error) {
  const seen = new Set<string>();
  return (stage: string, err: unknown) => {
    if (seen.has(stage)) return;
    seen.add(stage);
    log(`ループの「${stage}」で例外（以後この段の例外は記録しない）`, err);
  };
}
