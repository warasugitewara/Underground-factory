# 地下工場クリッカー 初版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 地下へ掘り進む工場を全画面マップで眺められる、クリッカー×タイクーン×放置のブラウザゲーム（日本語・ドット絵・セーブが消えない）の初版を作り、Cloudflare Workersに置ける静的サイトとしてビルドできる状態にする。

**Architecture:** `src/core` は DOM/PixiJS に依存しない純TSのゲーム計算（状態は1つの `GameState` オブジェクトを関数が書き換える）。`src/render` は PixiJS 8 でマップを描き、`src/ui` は Svelte 5 で HUD を描く。両者は `Game` クラス（`src/core/game.ts`）の状態とイベントを読むだけ。`src/save` が localStorage＋IndexedDB への保存と復旧を担う。数値・名前はすべて `src/content` のデータ。

**Tech Stack:** TypeScript 7 / Vite+ 1.9（`vp`）/ Svelte 5.60（runes）/ PixiJS 8.23 / Bun 1.4（パッケージマネージャ）/ Playwright 1.65 / Cloudflare Workers 静的アセット（wrangler）

**Spec:** `docs/superpowers/specs/2026-12-09-underground-factory-design.md`（必ず併読。§番号は設計書の節）

## Global Constraints

- UIの文言はすべて日本語。UI用の文言は `src/content/strings.ts` に集約し、コンテンツ定義は文言キーを持つ（§10）。
- 音は一切入れない（§2 非ゴール）。
- マップ移動に「矢印ボタンで少しずつ動く」操作を作らない。ドラッグ／ホイール／ピンチ／ミニマップクリック／「採掘場へ移動」のみ（§6）。
- `src/core/**` は `pixi.js`・`svelte`・DOM API（`window`・`document`・`localStorage`・`indexedDB`）を import／参照しない。
- 時刻は必ず注入された `now`（ms）を使う。`core` 内で `Date.now()` を呼ばない。乱数は注入された `Rng = () => number`。
- HUDの操作はすべて本物の `<button>`、タッチ領域 44px 以上、文字コントラスト 4.5:1 以上（§10）。
- フォント：見出しと数字は DotGothic16、本文は Zen Kaku Gothic New（Google Fonts）。HUD の文字はドット絵にしない（§7）。
- 配色（§7・モックアップ準拠）：地 `#17140f`、パネル `#221d16`、枠 `#3a3127`、文字 `#efe6d8`、補助文字 `#b4a792`、主役（お金）`#f2a33a`、電力 `#4cc9c0`。
- ドット絵は 16×16 基本タイル、整数倍、nearest（補間なし）。
- 依存の版（2026-12-09確認）：`vite-plus@^1.9.0`、`svelte@^5.60.2`、`@sveltejs/vite-plugin-svelte@^7.3.3`、`pixi.js@^8.23.0`、`typescript@^7.0.2`、`@playwright/test@^1.65.2`、`wrangler`（最新）。パッケージマネージャは Bun（`packageManager: "bun@1.4.4"`）。
- テストは `import { describe, it, expect, vi } from 'vite-plus/test'`。テスト実行は `vp test`、静的チェックは `vp check`、ビルドは `vp build`。
- コミットは各タスクの最後。メッセージ末尾に以下の2行を付ける：
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01PH8JWok6Av3UrBfyuntN3S`

## Review Focus

1. **バックグラウンドタブから復帰したときの巨大な dt**：requestAnimationFrame が止まっていた分を1回の `tick` で流すと、猫・フィーバー・深さが不正になる。5秒を超える dt はオフライン計算（上限あり）に回るべき → Task 13 のテスト `routes long frame gaps through offline`。
2. **時計の巻き戻り**（OSの時刻変更で `savedAt` が未来）：経過時間がマイナスになり、お金が減るなどしてはいけない。0として扱う → Task 8 のテスト `negative elapsed is treated as zero`。
3. **同じゲームを2つのタブで開く**：古いタブの自動セーブが新しい進行を上書きしてしまう。別タブの保存を検知したら、このタブは自動セーブを止めて知らせる → Task 9 のテスト `stops autosave when another tab saved newer data`。
4. **壊れた／古い／改ざんされたセーブ文字列の読み込み**：例外で落ちたり、今のゲームを壊したりしてはいけない。理由つきで拒否し、今の状態はそのまま → Task 9 のテスト `rejects malformed import without touching current state`。
5. **ストレージが使えない／容量オーバー**（プライベートモード・quota）：保存失敗でゲームが止まってはいけない。HUDに「セーブ失敗」を出して続行 → Task 9 のテスト `reports failure when localStorage throws`。

---

## File Structure

```
package.json / vite.config.ts / tsconfig.json / index.html / wrangler.jsonc / .gitignore / README.md
src/main.ts                     起動：セーブ読込→Game生成→PixiJSシーン→HUD→ループ→自動セーブ
src/core/types.ts               GameState ほか共有型
src/core/state.ts               newGame()
src/core/numbers.ts             formatJa()
src/core/effects.ts             効果の収集と倍率計算
src/core/graph.ts               生産グラフの構築と流量計算
src/core/rates.ts               電力・ライン・お金/秒・掘削m/秒のまとめ
src/core/actions.ts             クリック・購入・レベル上げ
src/core/dig.ts                 深さの進行（層をまたぐ区分計算）
src/core/cat.ts                 機嫌・餌・猫ポイント
src/core/fever.ts               鉱脈フィーバーの出現・獲得・期限
src/core/achievements.ts        実績判定
src/core/tick.ts                1ステップ進める
src/core/offline.ts             オフライン計算
src/core/prestige.ts            移転（転生）
src/core/game.ts                Game クラス（状態・イベント・コマンド・ループ）
src/content/types.ts            コンテンツ定義の型
src/content/balance.ts          定数（猫・フィーバー・オフライン等の既定値）
src/content/layers.ts / machines.ts / upgrades.ts / catUpgrades.ts / blueprintUpgrades.ts / achievements.ts
src/content/strings.ts          日本語辞書と t()
src/content/index.ts            CONTENT（全部まとめた Content オブジェクト）
src/save/serialize.ts           封筒形式・チェックサム・検証
src/save/migrations.ts          版ごとの移行
src/save/storage.ts             LocalSaveStore / SnapshotStore（IndexedDB）
src/save/autosave.ts            自動セーブ・タブ競合検知
src/save/transfer.ts            書き出し／読み込み
src/art/types.ts / palette.ts / build.ts / registry.ts / sprites/*.ts
src/render/world.ts             ワールド座標のレイアウト（純関数）
src/render/camera.ts            カメラ計算（純関数）
src/render/scene.ts             PixiJS シーン
src/render/input.ts             ポインタ／ホイール／ピンチ／クリック判定
src/ui/hud.svelte.ts            Game→HUD の橋渡し（runes）
src/ui/Hud.svelte ほか部品      ResourceBar / EffectChips / ShopPanel / CatWidget / MapControls / SaveStatus / WelcomeBack
tests/e2e/smoke.spec.ts         Playwright
```

## 並行実行の目安（マルチエージェント用）

依存関係から、次の組は同時に進めてよい：
- Task 1 の後：**Task 2・Task 3・Task 10** を並行
- Task 4 の後：**Task 5・Task 9・Task 11** を並行
- Task 8 の後：**Task 12・Task 13** を並行（Task 12 は Task 10・11 も必要）
- それ以外は番号順

---

### Task 1: プロジェクトの土台

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `src/vite-env.d.ts`, `wrangler.jsonc`, `.gitignore`, `README.md`
- Test: `src/core/sanity.test.ts`

**Interfaces:**
- Produces: `vp test` / `vp check` / `vp build` / `vp dev` が動く土台。`vite.config.ts` の `test.include = ['src/**/*.test.ts']`。ビルド出力は `dist/`。

- [ ] **Step 1: 依存を入れる**
  `package.json` に `"type": "module"`, `"packageManager": "bun@1.4.4"`, scripts `{"dev":"vp dev","build":"vp build","test":"vp test","check":"vp check","e2e":"playwright test --trace off"}` を置き、次を実行：
  ```bash
  bun add -d vite-plus@^1.9.0 typescript@^7.0.2 svelte@^5.60.2 @sveltejs/vite-plugin-svelte@^7.3.3 @playwright/test@^1.65.2 wrangler
  bun add pixi.js@^8.23.0
  ```
  Expected: `bun.lock` ができる。`bunx vp --version` が 1.9.x を表示。

- [ ] **Step 2: 設定ファイル**
  - `vite.config.ts`：`import { defineConfig } from 'vite-plus'`、`plugins: [svelte()]`、`base: process.env.BASE_PATH ?? '/'`、`test.include: ['src/**/*.test.ts']`、`lint.options: { typeAware: true, typeCheck: true }`、`lint.ignorePatterns: ['dist/**']`。
  - `tsconfig.json`：`strict: true`, `noUncheckedIndexedAccess: true`, `module/moduleResolution: "bundler"`, `target: "es2023"`, `lib: ["es2023","dom","dom.iterable"]`, `verbatimModuleSyntax: true`。
  - `index.html`：`<html lang="ja">`、Google Fonts の `DotGothic16` と `Zen Kaku Gothic New(400;700)` の link、`<div id="app"></div>`、`<script type="module" src="/src/main.ts">`。
  - `wrangler.jsonc`：`{"name":"underground-factory","compatibility_date":"2026-12-01","assets":{"directory":"./dist","not_found_handling":"single-page-application"}}`。
  - `.gitignore`：`node_modules`, `dist`, `test-results`, `playwright-report`, `.wrangler`。
  - `src/main.ts`：一時的に `document.querySelector('#app')!.textContent = '地下工場（仮）'`。

- [ ] **Step 3: テストを書く** `src/core/sanity.test.ts`：`it('runs', () => expect(1 + 1).toBe(2))`
- [ ] **Step 4: 確認**
  Run: `bunx vp test && bunx vp check && bunx vp build`
  Expected: テスト1件 PASS、check がエラー0、`dist/index.html` が生成される。`vp` が Bun をパッケージマネージャとして扱えない場合は、その事実（エラー文）を報告書に書き、Vite+ 標準のパッケージマネージャに切り替えてから続ける。
- [ ] **Step 5: README** にセットアップ（`bun install`）、`bunx vp dev`／`test`／`check`／`build`、デプロイ（`bunx wrangler deploy`）を日本語で数行。
- [ ] **Step 6: Commit** `chore: scaffold Vite+ / Svelte 5 / PixiJS project`

---

### Task 2: 日本語の数字表示

**Files:**
- Create: `src/core/numbers.ts`
- Test: `src/core/numbers.test.ts`

**Interfaces:**
- Produces: `formatJa(n: number): string`、`formatDuration(ms: number): string`

- [ ] **Step 1: 失敗するテスト**
  ```ts
  describe('formatJa', () => {
    it('below 1万 uses grouping and floors', () => {
      expect(formatJa(0)).toBe('0');
      expect(formatJa(9999)).toBe('9,999');
      expect(formatJa(1234.9)).toBe('1,234');
      expect(formatJa(12.34)).toBe('12.3');
      expect(formatJa(3.456)).toBe('3.45');
    });
    it('uses Japanese units with floor, 3 significant digits', () => {
      expect(formatJa(12345)).toBe('1.23万');
      expect(formatJa(123456)).toBe('12.3万');
      expect(formatJa(99999999)).toBe('9999万');
      expect(formatJa(5.5e8)).toBe('5.50億');
      expect(formatJa(1e12)).toBe('1.00兆');
      expect(formatJa(1e16)).toBe('1.00京');
      expect(formatJa(1e68)).toBe('1.00無量大数');
    });
    it('switches to exponent at 1e72', () => {
      expect(formatJa(1.5e72)).toBe('1.50e72');
    });
    it('never shows NaN or negatives', () => {
      expect(formatJa(Number.NaN)).toBe('0');
      expect(formatJa(-5)).toBe('0');
    });
  });
  describe('formatDuration', () => {
    it('formats h/m/s in Japanese', () => {
      expect(formatDuration(42_000)).toBe('42秒');
      expect(formatDuration(8 * 3600_000 + 5 * 60_000)).toBe('8時間5分');
    });
  });
  ```
- [ ] **Step 2: 失敗を確認** `bunx vp test src/core/numbers.test.ts` → FAIL（未定義）
- [ ] **Step 3: 実装**
  単位表 `[['万',1e4],['億',1e8],['兆',1e12],['京',1e16],['垓',1e20],['秭',1e24],['穣',1e28],['溝',1e32],['澗',1e36],['正',1e40],['載',1e44],['極',1e48],['恒河沙',1e52],['阿僧祇',1e56],['那由他',1e60],['不可思議',1e64],['無量大数',1e68]]`。値÷単位が 10未満→小数2桁、100未満→1桁、それ以上→0桁。すべて切り捨て（買えない額を「買える」と見せないため）。1e4未満は整数部を `toLocaleString('ja-JP')`、小数は同じ桁規則。1e72以上は仮数を2桁切り捨て＋`e`＋指数。
- [ ] **Step 4: PASS を確認**
- [ ] **Step 5: Commit** `feat(core): Japanese number formatting`

---

### Task 3: コンテンツ定義と文言

**Files:**
- Create: `src/content/types.ts`, `balance.ts`, `layers.ts`, `machines.ts`, `upgrades.ts`, `catUpgrades.ts`, `blueprintUpgrades.ts`, `achievements.ts`, `strings.ts`, `index.ts`
- Test: `src/content/content.test.ts`

**Interfaces:**
- Produces（`src/content/types.ts`）：
  ```ts
  export type Stage = 'mine' | 'transport' | 'smelt' | 'ship' | 'power' | 'dig' | 'cat';
  export type Placement = 'layer' | 'surface' | 'frontier';
  export type EffectTarget =
    | { kind: 'machine'; id: string } | { kind: 'stage'; stage: Stage } | { kind: 'global' }
    | { kind: 'powerUse' } | { kind: 'click' } | { kind: 'offlineCap' }
    | { kind: 'catBonus' } | { kind: 'catPointRate' } | { kind: 'catMoodDecay' } | { kind: 'feverDuration' };
  export interface Effect { target: EffectTarget; mul: number }
  export interface Unlock { depth?: number; machine?: { id: string; count: number }; blueprintUpgrade?: string }
  export interface LayerDef { id: string; nameKey: string; startDepth: number; endDepth: number; hardness: number;
    oreKey: string; oreValue: number; ingotValue: number; color: number; colorAlt: number }
  export interface MachineDef { id: string; nameKey: string; descKey: string; stage: Stage; placement: Placement;
    unlock: Unlock; baseCost: number; costGrowth: number; output: number; powerUse: number; sprite: string }
  export interface UpgradeDef { id: string; nameKey: string; descKey: string; cost: number; unlock: Unlock; effects: Effect[] }
  export interface PointUpgradeDef { id: string; nameKey: string; descKey: string; cost: number; unlock?: Unlock; effects: Effect[] }
  export interface AchievementDef { id: string; nameKey: string; descKey: string; check: (s: import('../core/types').GameState) => boolean }
  export interface Content { layers: LayerDef[]; machines: MachineDef[]; upgrades: UpgradeDef[];
    catUpgrades: PointUpgradeDef[]; blueprintUpgrades: PointUpgradeDef[]; achievements: AchievementDef[] }
  ```
  `output` の単位：mine/transport/smelt/ship＝個/秒、power＝発電量、dig＝掘削力/秒、cat（自動給餌機）＝1。
  - `strings.ts`：`export const ja: Record<string, string>`、`export function t(key: string, vars?: Record<string, string | number>): string`（`{name}` 置換。キーが無いときはキーそのものを返す）。
  - `balance.ts`：`export const BALANCE = { clickPowerBase: 1, catMoodDecayPerHour: 100 / 6, catFeedMood: 40, catFeedCooldownMs: 600_000, catBonusThreshold: 30, catBonusPct: 0.10, catPointHoursHappy: 2, catPointHoursSad: 6, feverIntervalMs: [180_000, 480_000], feverSpotLifetimeMs: 15_000, offlineCapHours: 8, blueprintDivisor: 1e9, autosaveMs: 30_000, snapshotMs: 600_000, snapshotKeep: 10 } as const`
  - `index.ts`：`export const CONTENT: Content`
- 中身：§8.9 の7層（表土・岩盤・鉄鉱層・金鉱層・地底湖・マグマ層・古代遺跡、深さ境目は表の例どおり、最終層の `endDepth = Infinity`）。機械は最低限：各段階（mine/transport/smelt/ship/power/dig）に深さで解放される2〜3段階＋猫用（自動給餌機、`stage:'cat'`, `placement:'surface'`, 古代遺跡で解放）。`placement` は mine/transport/smelt/power が `'layer'`、ship と cat が `'surface'`、dig が `'frontier'`。初期の表土で電力を使う機械は無し（`powerUse: 0`）、精錬炉が出る岩盤から電力が登場。アップグレード30〜40、猫強化8〜12、設計図アップグレード8〜12、実績30前後。`costGrowth` は 1.15 を基本とする。

- [ ] **Step 1: 失敗するテスト**（データの整合性）
  ```ts
  it('ids are unique per collection', ...);                       // layers/machines/upgrades/...
  it('layers are contiguous from 0 and last is Infinity', ...);    // layers[i].endDepth === layers[i+1].startDepth
  it('every nameKey/descKey/oreKey exists in ja', ...);
  it('every effect machine id refers to a machine', ...);
  it('every unlock.machine.id and unlock.blueprintUpgrade exists', ...);
  it('topsoil has a mine, a transport and a ship machine unlocked at depth 0', ...);
  it('no machine unlocked at depth < 50 uses power', ...);
  it('has an auto feeder machine with stage cat', ...);
  it('t() replaces {vars} and falls back to the key', () => {
    expect(t('missing.key')).toBe('missing.key');
  });
  ```
- [ ] **Step 2: FAIL を確認** → **Step 3: データと t() を実装** → **Step 4: PASS を確認**
- [ ] **Step 5: Commit** `feat(content): layers, machines, upgrades, achievements and ja strings`

---

### Task 4: ゲーム状態と効果

**Files:**
- Create: `src/core/types.ts`, `src/core/state.ts`, `src/core/effects.ts`
- Test: `src/core/effects.test.ts`, `src/core/purity.test.ts`

**Interfaces:**
- Consumes: Task 3 の `Content`, `Effect`, `EffectTarget`, `BALANCE`
- Produces：
  ```ts
  // types.ts
  export type Rng = () => number;
  export type FeverKind = 'frenzy' | 'drillRush' | 'lucky';
  export interface MachineInstance { id: number; type: string; layer: string; slot: number } // layer: 層id または 'surface' | 'frontier'
  export interface ActiveFever { kind: FeverKind; endsAt: number }
  export interface FeverSpot { layer: string; u: number; v: number; expiresAt: number } // u,v は層内の0..1座標
  export interface GameState {
    version: number; now: number; savedAt: number;
    money: number; earnedThisRun: number; earnedAllTime: number;
    depth: number; oreMinedAllTime: number;
    machines: MachineInstance[]; nextMachineId: number;
    upgrades: string[]; machineLevels: Record<string, number>;
    cat: { mood: number; points: number; pointProgress: number; lastFedAt: number; upgrades: string[] };
    blueprints: { total: number; unspent: number; upgrades: string[] };
    achievements: string[];
    fever: { nextSpawnAt: number; spot: FeverSpot | null; active: ActiveFever[] };
    stats: { clicks: number; relocations: number; feversClaimed: number; playMs: number };
  }
  export const SAVE_VERSION = 1;
  // state.ts
  export function newGame(now: number): GameState;   // money 0, depth 0, cat.mood 100, fever.nextSpawnAt = now + 180_000
  // effects.ts
  export function collectEffects(s: GameState, c: Content): Effect[];
  export function mult(effects: Effect[], target: EffectTarget): number;   // 該当 mul の積。該当なしは 1
  export function globalMultiplier(s: GameState, c: Content): number;      // 'global' の積
  export function isCatHappy(s: GameState): boolean;                       // mood >= BALANCE.catBonusThreshold
  ```
  `collectEffects` の出所：所持アップグレード、猫強化、設計図アップグレード、機械レベル（`{kind:'machine', id, mul: 1 + 0.01 * lvl}`）、設計図枚数（`{global, mul: 1 + 0.01 * total}`）、実績数（`{global, mul: 1 + 0.01 * count}`）、猫ごきげん（`isCatHappy` のとき `{global, mul: 1 + BALANCE.catBonusPct * mult(catBonus)}`）、発動中フィーバー（frenzy→`{global, mul: 7}`、drillRush→`{click, mul: 20}`）。`target` の一致は kind と id/stage の完全一致。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('mult multiplies matching effects only', () => {
    const e = [{ target: { kind: 'machine', id: 'drill' }, mul: 1.25 }, { target: { kind: 'machine', id: 'belt' }, mul: 2 }, { target: { kind: 'global' }, mul: 1.1 }];
    expect(mult(e, { kind: 'machine', id: 'drill' })).toBeCloseTo(1.25);
    expect(mult(e, { kind: 'stage', stage: 'mine' })).toBe(1);
  });
  it('cat happy gives +10% global, sad gives none', ...);   // mood 82 → 1.10, mood 10 → 1.00
  it('machine level 3 gives 1.03 on that machine', ...);
  it('blueprints total 5 and 2 achievements give 1.05 * 1.02 global', ...);
  it('active frenzy multiplies global by 7', ...);
  ```
  `purity.test.ts`：`src/core` 配下の `*.ts`（テスト以外）を `node:fs` で読み、`from 'pixi.js'`・`from 'svelte'`・`window.`・`document.`・`localStorage`・`indexedDB`・`Date.now(` が含まれないことを確認。
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(core): game state and effect aggregation`

---

### Task 5: 生産グラフ・電力・レート

**Files:**
- Create: `src/core/graph.ts`, `src/core/rates.ts`
- Test: `src/core/graph.test.ts`, `src/core/rates.test.ts`

**Interfaces:**
- Consumes: Task 4 の `GameState`, `collectEffects`, `mult`, `globalMultiplier`
- Produces：
  ```ts
  // graph.ts
  export type NodeStage = 'mine' | 'transport' | 'smelt' | 'ship';
  export interface GraphNode { id: string; layer: string; stage: NodeStage; capacity: number }
  export interface ProductionGraph { nodes: GraphNode[]; edges: Array<[from: string, to: string]> }
  export interface NodeFlow { inflow: number; ore: number; ingot: number; utilization: number } // utilization = 処理量/capacity（capacity 0 は 0）
  export function computeFlows(g: ProductionGraph): Map<string, NodeFlow>;
  // rates.ts
  export interface LayerLine { layer: string; ore: number; ingot: number; moneyPerSec: number; bottleneck: NodeStage | null; smeltShort: boolean }
  export interface Rates { moneyPerSec: number; digMetersPerSec: number; clickPower: number; clickMoney: number;
    powerGen: number; powerUse: number; powerEfficiency: number; lines: LayerLine[] }
  export function buildGraph(s: GameState, c: Content, powerEfficiency: number): ProductionGraph;
  export function computeRates(s: GameState, c: Content): Rates;
  export function currentLayer(depth: number, c: Content): LayerDef;
  ```
- 規則（設計書 §8.3・§8.4、ビルダーチェック反映）：
  - ノード id は `${layer}:${stage}`。到達済みの各層に mine→transport→smelt、全層の smelt → 共有の `surface:ship`。
  - 容量＝その層・その段階の機械の `output × 台数 × mult(machine) × mult(stage) × (powerUse>0 ? powerEfficiency : 1)` の合計。
  - 電力：`powerGen = Σ power機械 output × mult`、`powerUse = Σ 機械 powerUse × mult(powerUse)`、`powerEfficiency = powerUse <= powerGen ? 1 : powerGen / powerUse`。
  - お金/秒＝`Σ層 (ore × oreValue + ingot × ingotValue) × globalMultiplier`。
  - 掘削：`digMetersPerSec = Σ dig機械 output × mult × globalMultiplier / currentLayer(depth).hardness`。クリック：`clickPower = BALANCE.clickPowerBase × mult(click)`、`clickMoney = clickPower × currentLayer.oreValue × globalMultiplier`。
  - ボトルネック：その層の mine / transport と、飽和している（utilization ≥ 0.999）ship のうち、処理量を決めている段階。mine が最小なら `'mine'`（＝健全、表示は「採掘を増やす」）。`smeltShort` は smelt 容量 < 流入。
- `computeFlows` のアルゴリズム（トポロジカル順）：
  ```
  source（入辺なし）: out = capacity
  pipe（mine 以外の transport）: out = min(capacity, Σin)
  smelt（converter）: 入ってきた全量を通す。ingot += min(capacity, 入ってきた ore)、ore = 残り
  ship（共有）: 総流入 > capacity なら、各流入の ore と ingot を同じ比率 capacity/総流入 で縮める
  ```

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('line flow is the minimum of mine and transport', () => {
    // mine cap 10, transport cap 4, smelt cap 0, ship cap 100 → ore 4, ingot 0
  });
  it('smelter converts up to its capacity, rest stays ore', () => {
    // mine 10, transport 10, smelt 3 → ingot 3, ore 7
  });
  it('shared ship scales all layers proportionally', () => {
    // layer A flow 6, layer B flow 4, ship 5 → A 3, B 2
  });
  it('power shortage scales powered machines only', () => {
    // gen 50, use 100 → efficiency 0.5; powered smelter cap halves, unpowered drill unchanged
  });
  it('reports transport as bottleneck when it limits the line', ...);
  it('dig meters per sec divides by current layer hardness', ...);
  it('no machines → moneyPerSec 0 and no NaN', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(core): production graph, power and rates`

---

### Task 6: 操作（クリック・購入・レベル上げ）と深さの進行

**Files:**
- Create: `src/core/actions.ts`, `src/core/dig.ts`
- Test: `src/core/actions.test.ts`, `src/core/dig.test.ts`

**Interfaces:**
- Consumes: Task 5 の `computeRates`, `currentLayer`
- Produces：
  ```ts
  // dig.ts
  export function advanceDepth(s: GameState, c: Content, digPower: number): string[]; // digPower=掘削力（量）。層ごとに hardness で割って進める。新たに越えた層 id を返す
  export function unlockedLayers(s: GameState, c: Content): LayerDef[];             // startDepth <= depth の層
  export function isUnlocked(u: Unlock | undefined, s: GameState): boolean;
  // actions.ts
  export interface ClickResult { money: number; meters: number; newLayers: string[] }
  export function click(s: GameState, c: Content): ClickResult;
  export function machineCost(def: MachineDef, owned: number): number;                // floor(baseCost * costGrowth ** owned)
  export function ownedCount(s: GameState, type: string): number;
  export function buyMachine(s: GameState, c: Content, type: string, layer: string): boolean;
  export function buyUpgrade(s: GameState, c: Content, id: string): boolean;
  export function machineLevelCost(level: number): number;                            // level + 1（猫ポイント）
  export function levelMachine(s: GameState, type: string): boolean;
  export function buyCatUpgrade(s: GameState, c: Content, id: string): boolean;
  export function buyBlueprintUpgrade(s: GameState, c: Content, id: string): boolean;
  ```
- 規則：`buyMachine` の `layer` は placement が `'layer'` のとき解放済みの層 id、`'surface'`→`'surface'`、`'frontier'`→`'frontier'` のみ有効。`slot` は「同じ layer・同じ stage の既存台数」。お金不足・未解放・不正な layer は何も変えず false。`click` は `stats.clicks++`、`money += clickMoney`、`earnedThisRun`／`earnedAllTime` にも加算、`advanceDepth(clickPower)`。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('advanceDepth crosses layer boundaries using each layer hardness', () => {
    // topsoil hardness 1 (0-50), bedrock hardness 4: depth 45 + power 25 → 50 (5 used) then 20/4 = 5 → 55, returns ['bedrock']
  });
  it('machine cost grows by costGrowth', () => expect(machineCost({ baseCost: 10, costGrowth: 1.15 } as MachineDef, 2)).toBe(13));
  it('buyMachine spends money, assigns id/slot and layer', ...);
  it('buyMachine refuses when broke, locked, or layer not unlocked — state unchanged', ...);
  it('levelMachine costs level+1 cat points', ...);
  it('1000 rapid clicks stay finite and add exactly 1000 clicks', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(core): click, purchases and depth progression`

---

### Task 7: 猫・フィーバー・実績・1ステップ

**Files:**
- Create: `src/core/cat.ts`, `src/core/fever.ts`, `src/core/achievements.ts`, `src/core/tick.ts`
- Test: `src/core/cat.test.ts`, `src/core/fever.test.ts`, `src/core/tick.test.ts`

**Interfaces:**
- Consumes: Task 4〜6
- Produces：
  ```ts
  // cat.ts
  export function decayMood(s: GameState, c: Content, dtMs: number): void;       // 1時間あたり catMoodDecayPerHour × mult(catMoodDecay)、0で止まる
  export function canFeed(s: GameState): boolean;                                // now - lastFedAt >= catFeedCooldownMs
  export function feedCat(s: GameState): boolean;                                // mood = min(100, mood + catFeedMood)
  export function accrueCatPoints(s: GameState, c: Content, dtMs: number): number; // 増えた点数。happy は catPointHoursHappy 時間で1、そうでなければ catPointHoursSad 時間で1、× mult(catPointRate)
  export function runAutoFeeder(s: GameState): void;                             // 'cat' stage 機械を1台以上持ち canFeed なら feed
  // fever.ts
  export function updateFever(s: GameState, c: Content, rng: Rng): 'spawned' | 'expired' | null; // now >= nextSpawnAt で解放済み層に spot を置く。期限切れ spot と終わった active を消す
  export function claimFever(s: GameState, c: Content, rng: Rng): FeverKind | null;   // spot があれば kind を抽選（frenzy 0.5 / drillRush 0.25 / lucky 0.25）
  // 継続時間：frenzy 60s・drillRush 15s（× mult(feverDuration)）。lucky は即時 money += min(money × 0.15, moneyPerSec × 900)
  // achievements.ts
  export function checkAchievements(s: GameState, c: Content): string[];         // 新たに達成した id を追加して返す
  // tick.ts
  export interface TickEvents { newLayers: string[]; newAchievements: string[]; fever: 'spawned' | 'expired' | null; catPoints: number }
  export function tick(s: GameState, c: Content, dtMs: number, rng: Rng): TickEvents;
  ```
- `tick` の順序：`now += dtMs`、`playMs += dtMs` → `decayMood` → `runAutoFeeder` → `computeRates` → `money` と `earned*` に `moneyPerSec × dt` → `oreMinedAllTime` に鉱石流量 × dt → `advanceDepth(dig機械の掘削力 × dt)` → `accrueCatPoints` → `updateFever` → `checkAchievements`。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('mood falls from 100 to 0 in 6 hours and not below', ...);
  it('feed respects 10 minute cooldown', ...);
  it('happy cat earns 1 point per 2h, sad cat 1 per 6h', ...);
  it('fever spawns at nextSpawnAt, expires after 15s, next spawn within 180-480s', ...); // rng 固定
  it('claiming frenzy multiplies money gain by 7 for 60s', ...);
  it('tick with no machines only decays mood and advances time', ...);
  it('tick accumulates money = moneyPerSec * dt', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(core): cat, fever, achievements and tick`

---

### Task 8: オフライン・移転（転生）・バランス確認

**Files:**
- Create: `src/core/offline.ts`, `src/core/prestige.ts`
- Test: `src/core/offline.test.ts`, `src/core/prestige.test.ts`, `src/core/balance.test.ts`

**Interfaces:**
- Consumes: Task 4〜7
- Produces：
  ```ts
  // offline.ts
  export interface OfflineReport { elapsedMs: number; appliedMs: number; money: number; meters: number; catPoints: number; newLayers: string[]; catFellAsleep: boolean }
  export function offlineCapMs(s: GameState, c: Content): number;   // offlineCapHours × 3600_000 × mult(offlineCap)
  export function applyOffline(s: GameState, c: Content, elapsedMs: number): OfflineReport;
  // prestige.ts
  export function blueprintsFor(earnedAllTime: number): number;     // floor(cbrt(earnedAllTime / BALANCE.blueprintDivisor))
  export function pendingBlueprints(s: GameState): number;           // max(0, blueprintsFor(earnedAllTime) - blueprints.total)
  export function relocate(s: GameState): number;                    // 得た枚数を返す。0 なら何もしない
  ```
- オフライン規則（§8.8）：`elapsedMs < 0` は 0。`appliedMs = min(elapsed, cap)`。区間は「猫ボーナスが切れる時刻」で2つに分けて定常レートで計算（フィーバーは出さない、効果中のフィーバーは期限で切る）。深さは `advanceDepth` で層をまたいで進める。猫ポイントは各区間の happy/sad 速度で加算。`now += elapsedMs`（cap を超えた分も時間は進める）。
- 移転規則（§8.7）：リセット＝money・earnedThisRun・depth・machines・nextMachineId・upgrades・fever。保持＝earnedAllTime・machineLevels・cat 全部・blueprints（total += 得た枚数、unspent += 得た枚数）・achievements・stats（relocations++）。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('negative elapsed is treated as zero', () => { /* savedAt in the future → report.appliedMs 0, money unchanged */ });
  it('caps at 8 hours but advances the clock fully', ...);
  it('cat bonus stops mid-offline: money = happy segment * 1.1 rate + rest', ...);
  it('offline digging crosses into the next layer and reports it', ...);
  it('blueprintsFor uses the cube root', () => { expect(blueprintsFor(1e9)).toBe(1); expect(blueprintsFor(8e9)).toBe(2); expect(blueprintsFor(9.99e8)).toBe(0); });
  it('relocate keeps cat, machine levels, achievements and blueprints', ...);
  it('relocate with nothing pending changes nothing', ...);
  ```
  `balance.test.ts`（§8.12 の目安を固定）：新規ゲームを、1秒あたり5クリック＋「買える中で一番安い、解放済みの機械を、最も深い解放済みの層に買う」貪欲ボットで `tick(100ms)` を回し、
  ```ts
  it('first machine is affordable within 60s', ...);
  it('reaches bedrock (50m) between 5 and 15 minutes', ...);
  ```
  この2つが通るように `src/content` の数値を調整してよい（ロジックではなく数値で合わせる）。
- [ ] **Step 2: FAIL** → **Step 3: 実装と数値調整** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(core): offline progress, relocation and balance checks`

---

### Task 9: セーブ（保存・復旧・書き出し・タブ競合）

**Files:**
- Create: `src/save/serialize.ts`, `src/save/migrations.ts`, `src/save/storage.ts`, `src/save/autosave.ts`, `src/save/transfer.ts`
- Test: `src/save/serialize.test.ts`, `src/save/storage.test.ts`, `src/save/autosave.test.ts`, `src/save/transfer.test.ts`

**Interfaces:**
- Consumes: Task 4 の `GameState`, `SAVE_VERSION`, `newGame`
- Produces：
  ```ts
  // serialize.ts
  export interface Envelope { app: 'underground-factory'; v: number; savedAt: number; sum: string; data: string } // data = JSON.stringify(state), sum = FNV-1a 32bit hex(data)
  export function encode(s: GameState, savedAt: number): string;   // JSON.stringify(Envelope)
  export type DecodeResult = { ok: true; state: GameState } | { ok: false; reason: 'parse' | 'app' | 'checksum' | 'version' | 'shape' };
  export function decode(text: string): DecodeResult;               // 検証→migrate→形の検証（必須キーと型）
  // migrations.ts
  export const migrations: Record<number, (raw: any) => any>;        // v→v+1。初版は空
  export function migrate(raw: unknown, fromVersion: number): unknown;
  // storage.ts
  export interface KeyValue { get(k: string): string | null; set(k: string, v: string): void }   // localStorage 互換
  export class LocalSaveStore { constructor(kv: KeyValue); save(text: string): void; load(): GameState | null } // 'ugf.save.main' と 'ugf.save.prev'。読めなければ prev
  export interface SnapshotStore { put(text: string, at: number): Promise<void>; latest(): Promise<string | null>; list(): Promise<Array<{ at: number }>> }
  export function createIndexedDbSnapshots(dbName?: string, keep?: number): SnapshotStore;   // 'ugf' / 'snapshots' / 最大10件
  export async function loadBest(local: LocalSaveStore, snaps: SnapshotStore): Promise<GameState | null>;
  // autosave.ts
  export type SaveStatus = { kind: 'ok'; at: number } | { kind: 'failed'; at: number } | { kind: 'otherTab' };
  export function createAutosaver(o: { getState: () => GameState; local: LocalSaveStore; snaps: SnapshotStore; now: () => number;
    onStatus: (st: SaveStatus) => void; tabId: string; channel?: { postMessage(m: unknown): void; onmessage: ((e: { data: any }) => void) | null } }):
    { saveNow(): void; tick(): void; stop(): void };   // tick() を1秒ごとに呼ぶ想定。autosaveMs ごとに保存、snapshotMs ごとにスナップショット
  // transfer.ts
  export function exportFileName(now: number): string;               // 'underground-factory-YYYYMMDD-HHmm.json'
  export function toShareText(s: GameState, now: number): string;     // base64(UTF-8 encode(s))
  export function importText(text: string): DecodeResult;              // .json の封筒そのままでも base64 でも受ける
  ```
- 起動時に `navigator.storage?.persist?.()` を呼ぶのは `main.ts`（Task 14）。
- タブ競合：保存のたびに `channel.postMessage({ type: 'saved', tabId, savedAt })`。自分以外の tabId から自分の最終保存より新しい `savedAt` を受けたら、自動保存を止めて `onStatus({kind:'otherTab'})`。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('encode/decode round-trips a game', ...);
  it('detects checksum tampering', ...);           // data を1文字変える → reason 'checksum'
  it('rejects malformed import without touching current state', () => {
    for (const bad of ['', 'null', '{"app":"x"}', 'not base64 ###', '{}']) expect(importText(bad).ok).toBe(false);
  });
  it('rejects a newer save version', ...);          // v = SAVE_VERSION + 1 → 'version'
  it('falls back to prev when main is corrupted', ...);
  it('reports failure when localStorage throws', ...); // set が QuotaExceededError を投げる → onStatus failed、例外は外に出ない
  it('stops autosave when another tab saved newer data', ...);
  it('accepts both raw envelope json and base64 share text', ...);
  ```
  IndexedDB のテストは `fake-indexeddb` を devDependency に入れて使ってよい。
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(save): checksummed saves, backups, autosave and import/export`

---

### Task 10: ドット絵の仕組みと素材

**Files:**
- Create: `src/art/types.ts`, `src/art/palette.ts`, `src/art/build.ts`, `src/art/registry.ts`, `src/art/sprites/*.ts`
- Test: `src/art/art.test.ts`

**Interfaces:**
- Produces：
  ```ts
  // types.ts
  export interface SpriteDef { name: string; w: number; h: number; palette: Record<string, string | null>; frames: string[][]; fps: number } // frames[i] は h 行、各行 w 文字。'.' は透明
  // build.ts
  export function toRgba(def: SpriteDef, frame: number): Uint8ClampedArray;   // w*h*4
  // registry.ts
  export function allSprites(): SpriteDef[];
  export function getSprite(name: string): SpriteDef;                           // 無ければ例外
  export function tintOre(base: SpriteDef, color: string): SpriteDef;           // 鉱石・インゴットの層ごとの色替え
  ```
- 必要な素材名（§7）：`hq`, `cat-house`, `ship-depot`, `drill`, `drill-fast`, `digger`, `belt`(4コマ), `cart`, `smelter`, `blast-furnace`, `sorter`, `elevator`, `gen-coal`, `gen-hydro`, `gen-geo`, `auto-feeder`, `ancient-machine`, `ore`, `ingot`, `fever-vein`(2コマ), `dig-face`, `ground-<layerId>`×7（2バリエーション）, `cat-walk`(4コマ), `cat-sleep`(2コマ), `cat-eat`(2コマ), `warn`（ボトルネック印）。Task 3 の `MachineDef.sprite` はこの名前を使う（Task 3 と名前を突き合わせ、ずれたら Task 3 側を直す）。16×16 基本、建物は 32×32 可。色は Global Constraints の配色と層の色に合わせる。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('every sprite has consistent frame sizes and only palette chars', ...);
  it('toRgba makes "." transparent and maps colors', ...);
  it('every MachineDef.sprite exists in the registry', ...);  // CONTENT を import
  it('has a ground sprite for every layer', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: 仕組みと素材を実装** → **Step 4: PASS**
- [ ] **Step 5: 目視用** `bunx vp dev` で開ける `art-preview.html`（全スプライトを4倍で並べる。本番ビルドの入力には含めない）を作り、スクリーンショットを報告書に添付。
- [ ] **Step 6: Commit** `feat(art): pixel sprite pipeline and v1 sprites`

---

### Task 11: ワールドのレイアウトとカメラ（純関数）

**Files:**
- Create: `src/render/world.ts`, `src/render/camera.ts`
- Test: `src/render/world.test.ts`, `src/render/camera.test.ts`

**Interfaces:**
- Consumes: Task 4 の `GameState`、Task 3 の `Content`
- Produces：
  ```ts
  // world.ts（単位はワールドpx）
  export const TILE = 16, WORLD_W = 1920, SURFACE_H = 192, LAYER_H = 384;
  export interface Rect { x: number; y: number; w: number; h: number }
  export interface WorldLayout { width: number; height: number; surface: Rect; layers: Array<{ id: string; rect: Rect; unlocked: boolean }>;
    shaftX: number; frontierY: number; digFace: Rect; slots: Map<number, Rect>; overflow: Array<{ layer: string; stage: string; count: number; at: Rect }> }
  export function depthToY(depth: number, c: Content): number;   // 層内は線形。層 i の上端 = SURFACE_H + i*LAYER_H
  export function yToDepth(y: number, c: Content): number;
  export function layoutWorld(s: GameState, c: Content): WorldLayout;
  // camera.ts
  export interface Camera { x: number; y: number; zoom: number }   // 画面中央が見ているワールド座標
  export const ZOOM_MIN = 0.5, ZOOM_MAX = 4;
  export function clampCamera(cam: Camera, view: { w: number; h: number }, world: { w: number; h: number }): Camera;
  export function panBy(cam: Camera, dxScreen: number, dyScreen: number): Camera;
  export function zoomAt(cam: Camera, factor: number, screenPt: { x: number; y: number }, view: { w: number; h: number }): Camera; // 指した点が動かない
  export function screenToWorld(cam: Camera, p: { x: number; y: number }, view: { w: number; h: number }): { x: number; y: number };
  export function centerOn(cam: Camera, worldY: number): Camera;
  ```
- 配置規則：各層の中を段階ごとの区画に分ける（左から mine・transport・smelt・power）。区画ごとに 6列×3行のスロット。スロットを超えた台数は `overflow` にまとめ「×N」を出す位置を返す。surface には hq・cat-house・ship・cat 機械。`frontierY = depthToY(depth)`、`digFace` は縦穴の最前線にある 192×96 の矩形（クリック対象）。未到達の層は `unlocked:false`。

- [ ] **Step 1: 失敗するテスト**
  ```ts
  it('depthToY and yToDepth are inverse', ...);
  it('machines get stable slots per layer and stage; overflow beyond 18', ...);
  it('digFace sits at the frontier', ...);
  it('zoomAt keeps the pointed world point fixed', ...);
  it('clampCamera keeps the view inside the world and zoom within 0.5..4', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: 実装** → **Step 4: PASS**
- [ ] **Step 5: Commit** `feat(render): world layout and camera math`

---

### Task 12: PixiJS のマップ描画と入力

**Files:**
- Create: `src/render/scene.ts`, `src/render/input.ts`
- Test: `src/render/input.test.ts`

**Interfaces:**
- Consumes: Task 10（`allSprites`, `toRgba`, `getSprite`, `tintOre`）、Task 11（`layoutWorld`, カメラ関数）、Task 13 の `Game`（`game.state`, `game.rates()`, `game.on`, `game.click()`, `game.claimFever()`）。Task 13 と並行で進める場合は、`Game` を次の形の引数として受ける：`{ state: GameState; rates(): Rates; click(): ClickResult; claimFever(): FeverKind | null; on(ev: string, cb: (...a: any[]) => void): () => void }`
- Produces：
  ```ts
  export interface MapView { camera(): Camera; jumpToDepth(depth: number): void; jumpToFrontier(): void; zoomBy(f: number): void;
    onCameraChange(cb: (cam: Camera, view: { w: number; h: number }) => void): () => void; destroy(): void }
  export async function createScene(host: HTMLElement, game: GameLike, c: Content): Promise<MapView>;
  // input.ts（純関数部分）
  export type Gesture = { kind: 'pan'; dx: number; dy: number } | { kind: 'zoom'; factor: number; at: { x: number; y: number } } | { kind: 'tap'; at: { x: number; y: number } };
  export function interpretWheel(e: { deltaY: number; ctrlKey: boolean; x: number; y: number }): Gesture;        // ctrl→zoom、それ以外→縦pan
  export function interpretPointers(prev: PointerSnapshot, next: PointerSnapshot): Gesture | null;              // 1本指ドラッグ→pan、2本指→pinch zoom、移動 < 6px で離した→tap
  ```
- 描画内容（§6・§7）：地上（hq・猫小屋・出荷所）、層ごとの地面タイル、縦穴、機械（スプライトのコマ送り）、ベルト上を流れる鉱石・インゴット（流量に比例した数、上限あり）、ボトルネック工程の上の `warn` 印と手前に溜まる鉱石の演出、`digFace`（ホバーで枠が光る、クリックで `game.click()` と「+X G」の浮き上がり）、フィーバーの光る鉱脈（クリックで `claimFever()`）、猫（歩く・寝る・食べる。機嫌0近くで寝る）、未到達部分は暗く。`Application` は `antialias:false`、`TextureSource.defaultOptions.scaleMode = 'nearest'`、画面外の機械は `visible=false`（カリング）。

- [ ] **Step 1: 失敗するテスト**（input の純関数）
  ```ts
  it('wheel without ctrl pans vertically, with ctrl zooms', ...);
  it('two-pointer spread zooms in around the midpoint', ...);
  it('short press without movement is a tap, drag is a pan', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: input と scene を実装** → **Step 4: PASS**
- [ ] **Step 5: 目視確認**：機械を数種類買った状態のセーブを作り、`bunx vp dev` を Playwright で開いて 1280×800 のスクリーンショットを撮り、報告書に添付する（D案の配置と見比べられるように）。
- [ ] **Step 6: Commit** `feat(render): PixiJS factory map with input`

---

### Task 13: Game クラスと HUD（Svelte 5）

**Files:**
- Create: `src/core/game.ts`, `src/ui/hud.svelte.ts`, `src/ui/Hud.svelte`, `src/ui/ResourceBar.svelte`, `src/ui/EffectChips.svelte`, `src/ui/ShopPanel.svelte`, `src/ui/CatWidget.svelte`, `src/ui/MapControls.svelte`, `src/ui/SaveStatus.svelte`, `src/ui/WelcomeBack.svelte`, `src/ui/hud.css`
- Test: `src/core/game.test.ts`

**Interfaces:**
- Consumes: Task 4〜9
- Produces：
  ```ts
  export type GameEvent = 'change' | 'layerUnlocked' | 'achievement' | 'feverSpawn' | 'offline';
  export class Game {
    constructor(o: { content: Content; state: GameState; rng?: Rng });
    readonly content: Content; state: GameState;
    rates(): Rates;                                  // 状態が変わるまでキャッシュ
    advance(realNow: number): void;                  // 前回からの dt（初回は state.savedAt からの経過）。dt < 0 は 0。dt > 5000 は applyOffline（'offline' を emit）、それ以外は 100ms 固定ステップの tick
    click(): ClickResult; buyMachine(type: string, layer: string): boolean; buyUpgrade(id: string): boolean;
    levelMachine(type: string): boolean; buyCatUpgrade(id: string): boolean; buyBlueprintUpgrade(id: string): boolean;
    feedCat(): boolean; claimFever(): FeverKind | null; relocate(): number; replaceState(s: GameState): void;
    on(ev: GameEvent, cb: (payload?: unknown) => void): () => void;
  }
  // hud.svelte.ts
  export function createHud(game: Game, map: MapView, saver: { saveNow(): void }, getSaveStatus: () => SaveStatus): HudModel; // $state を 10Hz で更新
  ```
- HUD（§6 の D案。モックアップ https://claude.ai/artifact/T59XQ9EbncqtD9FdNWR8y3 の `PlanD`）：
  - 左上 ResourceBar：お金（主表示）、鉱石の流量「+N/秒」、電力 使用/発電＋バー、猫ポイント、深さ。その下に EffectChips（発動中の効果。フィーバーは光らせて残り秒数）。
  - 右 ShopPanel（幅300px、上下16px余白で浮かぶ）：上部 SaveStatus（「自動セーブ済み・N秒前」／「セーブ失敗」／「別のタブで開かれています」）と「セーブを書き出す」「読み込む」。タブ「機械／効果／猫／転生」。機械タブは上に「置く層」の選択（既定＝最も深い解放済みの層）。各行：名前・所持数・説明・価格ボタン（買えないときは無効表示）。未解放は「？？？ 深さ○m で解放」。猫タブ：猫強化と機械レベル上げ。転生タブ：得られる設計図の枚数・説明・確認ダイアログ付きの移転ボタン・設計図アップグレード。いまのボトルネック（例「いまのボトルネック：表土の運搬」）を機械タブの先頭に出す。
  - ショップ左隣 MapControls：拡大・縮小、縦ミニマップ（表示範囲の枠、クリックでその深さへ `jumpToDepth`、フィーバーの印）、「採掘場へ移動」（`jumpToFrontier`）。
  - 左下 CatWidget：猫の顔（ドット絵）、機嫌バー、「餌をあげる」（クールダウン中は残り時間）。
  - 上中央 WelcomeBack：`offline` 発生時に「おかえり！留守の{時間}で お金 +{X}」（猫が寝ていたら一言）、「受け取る」で閉じる（お金はすでに加算済み）。
  - 幅768px未満：資源は上部1行、ShopPanel は下から引き出すシート（閉時はタブのみ）、CatWidget はアイコン化。

- [ ] **Step 1: 失敗するテスト**（Game）
  ```ts
  it('routes long frame gaps through offline', () => {
    // advance(t0) → advance(t0 + 60_000) で 'offline' が1回 emit、mood は60秒分だけ下がる、フィーバーは出ない
  });
  it('runs fixed 100ms ticks for normal frames', ...);    // advance を16ms刻みで1秒 → tick 10回
  it('emits layerUnlocked when a click crosses a boundary', ...);
  it('rates() is cached until state changes', ...);
  ```
- [ ] **Step 2: FAIL** → **Step 3: Game を実装** → **Step 4: PASS**
- [ ] **Step 5: HUD 部品を実装**（Svelte 5 runes：`$state`・`$derived`・`$props`。数字は `formatJa`、文言は `t()`）
- [ ] **Step 6: 確認** `bunx vp check && bunx vp test` → エラー0・全 PASS
- [ ] **Step 7: Commit** `feat(ui): Game class and Svelte 5 HUD`

---

### Task 14: 結合・通しテスト・公開準備

**Files:**
- Modify: `src/main.ts`, `README.md`
- Create: `tests/e2e/smoke.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Consumes: すべて

- [ ] **Step 1: `main.ts`**：`navigator.storage?.persist?.()` → `loadBest()`（無ければ `newGame(Date.now())`）→ `new Game({ content: CONTENT, state })`（初回の `advance` が保存時刻からの経過をオフラインとして処理し、WelcomeBack が出る）→ `createScene` → `createHud`（Svelte の `mount`）→ rAF で `game.advance(performance.timeOrigin + performance.now())` と描画 → `createAutosaver`（`BroadcastChannel('ugf')`、`tabId = crypto.randomUUID()`）、`visibilitychange`（hidden）と `pagehide` で `saveNow()`。
- [ ] **Step 2: 失敗する通しテスト** `tests/e2e/smoke.spec.ts`（`playwright.config.ts` は `webServer: { command: 'bunx vp build && bunx vp preview --port 4173', port: 4173 }`, `use.baseURL`）：
  ```ts
  test('boots in Japanese', async ({ page }) => { /* 「地下工場」と「自動セーブ」が見える */ });
  test('clicking the dig face earns money', ...);            // 掘削の最前線をクリック → お金表示が増える
  test('buying a machine shows it on the map and in the shop count', ...);
  test('reload keeps progress', ...);                         // saveNow をHUDの書き出し以外の手段で起こす：visibilitychange を発火 → reload → お金が残る
  test('exported save can be imported', ...);
  test('jump to frontier and minimap work without arrow buttons', ...);
  ```
- [ ] **Step 3: 実行** `bunx playwright test --trace off` → FAIL を確認後、結合の不足を直して全 PASS
- [ ] **Step 4: 総合確認** `bunx vp check && bunx vp test && bunx vp build`、`dist/` のサイズを報告。1280×800 と 390×844 のスクリーンショットを撮って報告書に添付。
- [ ] **Step 5: README** に遊び方（掘る・機械・効果・猫・転生・セーブの書き出し）と `bunx wrangler deploy` の手順を追記。
- [ ] **Step 6: Commit** `feat: wire up game, e2e smoke tests and deploy config`
