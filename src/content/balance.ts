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
  offlineCapHours: 8,
  blueprintDivisor: 5e12,
  /** 実績1つごとの全体の生産の上乗せ（0.01 = +1%）。 */
  achievementBonus: 0.01,
  /** 実績1つごとの猫のミルク（0.04 = 4%）。子猫の強化はミルクに比例して効く。 */
  milkPerAchievement: 0.04,
  autosaveMs: 30_000,
  snapshotMs: 600_000,
  snapshotKeep: 10,
} as const;
