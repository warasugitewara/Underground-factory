import { achievements } from "./achievements";
import { blueprintUpgrades } from "./blueprintUpgrades";
import { catUpgrades } from "./catUpgrades";
import { layers } from "./layers";
import { machines } from "./machines";
import type { Content } from "./types";
import { upgrades } from "./upgrades";

export const CONTENT: Content = {
  layers,
  machines,
  upgrades,
  catUpgrades,
  blueprintUpgrades,
  achievements,
};
export { BALANCE } from "./balance";
export { t, ja } from "./strings";
export type * from "./types";
