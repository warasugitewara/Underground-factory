import { achievements } from "./achievements";
import { blueprintUpgrades } from "./blueprintUpgrades";
import { catUpgrades } from "./catUpgrades";
import { city } from "./city";
import { layers } from "./layers";
import { machines } from "./machines";
import { partUpgrades, parts } from "./parts";
import { seasons } from "./seasons";
import type { Content } from "./types";
import { upgrades } from "./upgrades";

export const CONTENT: Content = {
  layers,
  machines,
  upgrades,
  catUpgrades,
  blueprintUpgrades,
  achievements,
  seasons,
  parts,
  partUpgrades,
  city,
};
export { BALANCE } from "./balance";
export { t, ja } from "./strings";
export type * from "./types";
