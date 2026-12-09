export type Rng = () => number;
export type FeverKind = "frenzy" | "drillRush" | "lucky";
export interface MachineInstance {
  id: number;
  type: string;
  layer: string;
  slot: number;
} // layer: 層id または 'surface' | 'frontier'
export interface ActiveFever {
  kind: FeverKind;
  endsAt: number;
}
export interface FeverSpot {
  layer: string;
  u: number;
  v: number;
  expiresAt: number;
} // u,v は層内の0..1座標
export interface GameState {
  version: number;
  now: number;
  savedAt: number;
  money: number;
  earnedThisRun: number;
  earnedAllTime: number;
  depth: number;
  oreMinedAllTime: number;
  machines: MachineInstance[];
  nextMachineId: number;
  upgrades: string[];
  machineLevels: Record<string, number>;
  cat: {
    mood: number;
    points: number;
    pointProgress: number;
    lastFedAt: number;
    upgrades: string[];
  };
  blueprints: { total: number; unspent: number; upgrades: string[] };
  achievements: string[];
  fever: { nextSpawnAt: number; spot: FeverSpot | null; active: ActiveFever[] };
  stats: { clicks: number; relocations: number; feversClaimed: number; playMs: number };
}
export const SAVE_VERSION = 1;
