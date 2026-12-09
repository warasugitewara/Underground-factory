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
  offlineCapHours: 8,
  blueprintDivisor: 5e12,
  /** 実績1つごとの全体の生産の上乗せ（0.01 = +1%）。 */
  achievementBonus: 0.01,
  autosaveMs: 30_000,
  snapshotMs: 600_000,
  snapshotKeep: 10,
} as const;
