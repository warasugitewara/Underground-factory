export const BALANCE = {
  clickMoneyBase: 1,
  clickPowerBase: 0.01,
  catMoodDecayPerHour: 100 / 6,
  catFeedMood: 40,
  catFeedCooldownMs: 600_000,
  catBonusThreshold: 30,
  catBonusPct: 0.1,
  /** 餌1回で貯まる猫ポイントの進み（0.25 なら4回で1点）。 */
  catFeedPointProgress: 0.25,
  catPointHoursHappy: 4,
  catPointHoursSad: 12,
  /** 猫が何かを見つけてくる間隔（機嫌が良いあいだ）と、持ってくるお金（収入の何秒分、最低いくら）。 */
  catFindIntervalMs: [1_200_000, 2_400_000],
  catFindIncomeSec: 60,
  catFindMinMoney: 10,
  feverIntervalMs: [180_000, 480_000],
  feverSpotLifetimeMs: 15_000,
  /** 工程スペシャル：その工程の機械1台ごとの倍率の上乗せ、倍率の上限、効果時間（feverDuration で伸びる）。 */
  specialPerMachine: 0.1,
  specialMaxMul: 20,
  specialDurationMs: 30_000,
  /** 工程スペシャルを引ける、その工程の機械の台数（地上・全部の層を合わせて）。 */
  specialMinMachines: 10,
  /** 時間つきのフィーバーをつかまえたとき、次の鉱脈が早まる確率。 */
  feverComboChance: 0.25,
  /**
   * 猫をなでたときのフィーバー（試遊レビュー）：なでるたびにごく低い確率で、短い鉱脈フィーバー（生産x7）。
   * 連打で狙えないよう、くじを引けるのは rollGapMs に1回まで、当たったら cooldownMs のあいだは引かない。
   * 効果時間は feverDuration で伸びない（鉱脈のほうの強化を猫に流さない）。
   */
  catPetFever: { chance: 1 / 300, rollGapMs: 2_000, cooldownMs: 600_000, durationMs: 15_000 },
  /**
   * 機械のティア（I2）：同じ種類・同じ層の機械を tierSize 台まとめると1つ上のティア（10台分・100台分）。
   * まとめた機械の生産は1ティアごとに ×tierOutputBonus、電力は ×tierPowerMul。まとめる値段は、その層で
   * 次の1台の値段の tierMergeCost 倍（改良型 2倍、上位型 20倍）。
   */
  tierSize: 10,
  tierOutputBonus: 1.2,
  tierPowerMul: 0.8,
  tierMergeCost: { 2: 2, 3: 20 },
  /**
   * 層ごとの設定（I3 オーバークロック・I4 モジュールの枠。Ruling AR、数は Ruling AS）。この深さから、
   * 着いたすべての層で使える。効くのは層に置いた機械（発電機を除く）。「電動」= 電力を使う機械。
   * - オーバークロック（無料で入り切り）：電動の機械の生産 ×1.25・電力 ×5。
   * - モジュールの枠（層ごとに2つまで。枠はお金で買い、はめる・入れ替えるのは無料）：
   *   枠 i の値段は layerSlotCost[i] × その層の costMul。
   *   速度：電動の機械の生産 ×1.25・電力 ×1.6。生産性：その層の品物の値段 ×1.15・機械の生産 ×0.9・
   *   電動の機械の電力 ×1.3。効率：電動の機械の電力 ×0.7。同じモジュール2つは掛け合わせる。
   * Ruling AS：はじめの数（×2・×4 など）は強すぎた（ボットで設計図が倍、マグマが1晩早い）。
   */
  layerSettingsDepth: 50,
  layerSlotCost: [200_000, 20_000_000],
  overclockOut: 1.25,
  overclockPower: 5,
  modules: {
    speed: { out: 1.25, plainOut: 1, power: 1.6, value: 1 },
    prod: { out: 0.9, plainOut: 0.9, power: 1.3, value: 1.15 },
    eff: { out: 1, plainOut: 1, power: 0.7, value: 1 },
  },
  /**
   * 地底のワーム（C6、Cookie Clicker の Wrinkler から）。depth の深さから、巣穴を nestCost で開けると
   * 呼べる（呼ぶのはいつでも止められる）。遊んでいるあいだ spawnMs ごとに1匹、最大 max 匹まで、
   * 着いた層のうち depth より深い層に出る。1匹ごとに収入の suck を吸ってお腹にためる（留守中も）。
   * 押して倒すと、ためた分の returnBase 倍が返る。付いていた時間1時間ごとに +returnPerHour、最大
   * returnMax 倍。goldenChance で金色のワーム（返る倍率がさらに goldenMul 倍）。
   * 元の Wrinkler は1匹で −5%、倒すと吸った分の 1.1 倍（光るものは 3.3 倍）。時間で増える分はこのゲームの独自。
   */
  worm: {
    depth: 150,
    nestCost: 1_000_000,
    max: 5,
    suck: 0.05,
    returnBase: 1.1,
    returnPerHour: 0.1,
    returnMax: 2,
    goldenChance: 0.01,
    goldenMul: 3,
    spawnMs: [60_000, 180_000],
  },
  /**
   * 季節の鉱石（C13）。depth の深さから、季節のあいだに鉱脈を oreEvery 回つかまえるごとに、
   * その季節のまだ見つけていない鉱石が1つ見つかる。1つにつき全体の生産 +oreBonus（移転しても残る）。
   */
  season: { depth: 50, oreEvery: 3, oreBonus: 0.01 },
  /**
   * 部品と自動クラフト（I6）。depth の深さから工房を建てられる。工房のレベル L で1秒に
   * L × ratePerLevel 回作る（部品1つ = 1回。下の部品もその場で作ればそのぶん回数を使う）。
   * レベル L → L+1 の値段は levelCost × levelCostGrowth^L。延べ棒は、その層で売る分の ingotShare までしか使わない。
   */
  craft: {
    depth: 150,
    ratePerLevel: 0.5,
    maxLevel: 10,
    levelCost: 1_000_000,
    levelCostGrowth: 8,
    ingotShare: 0.5,
  },
  offlineCapHours: 8,
  blueprintDivisor: 5e12,
  /** 実績1つごとの全体の生産の上乗せ（0.01 = +1%）。 */
  achievementBonus: 0.01,
  /** 実績1つごとの猫のミルク（0.04 = 4%）。子猫の強化はミルクに比例して効く。 */
  milkPerAchievement: 0.04,
  autosaveMs: 30_000,
  snapshotMs: 600_000,
  /** 残す自動バックアップの数。減らすと、次に作るときに、はみ出した古いものが消える。 */
  snapshotKeep: 10,
} as const;
