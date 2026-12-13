// 季節の鉱石（C13）。実際の日付で季節が来て、そのあいだに鉱脈をつかまえると季節の鉱石が見つかる。
// 日付は Cookie Clicker の季節（ハロウィン 10/24〜10/31、クリスマス 12/15〜）を参考に、
// 正月と夏を足した。見つけた鉱石は移転しても残り、1つにつき全体の生産 +1%（BALANCE.season）。
import type { SeasonDef } from "./types";

const ores = (id: string) => [1, 2, 3, 4, 5].map((i) => `${id}-${i}`);

export const seasons: SeasonDef[] = [
  {
    id: "newyear",
    nameKey: "season.newyear",
    from: [1, 1],
    to: [1, 7],
    ores: ores("newyear"),
    color: 0xffe27a,
  },
  {
    id: "summer",
    nameKey: "season.summer",
    from: [7, 20],
    to: [8, 31],
    ores: ores("summer"),
    color: 0x8ad8ff,
  },
  {
    id: "halloween",
    nameKey: "season.halloween",
    from: [10, 24],
    to: [10, 31],
    ores: ores("halloween"),
    color: 0xff9a3a,
  },
  {
    id: "christmas",
    nameKey: "season.christmas",
    from: [12, 15],
    to: [12, 25],
    ores: ores("christmas"),
    color: 0xff6a6a,
  },
];
