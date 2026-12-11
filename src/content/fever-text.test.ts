import { describe, expect, it } from "vite-plus/test";
import { feverClaimText, feverMul, specialChipText } from "./fever-text";
import { t } from "./strings";

describe("fever texts", () => {
  it("names the stage, the machine count and the mul for a special (at most one decimal)", () => {
    expect(feverClaimText({ kind: "special", stage: "transport", count: 10, mul: 2 })).toBe(
      "運搬スペシャル：運搬の機械10台で生産×2",
    );
    expect(feverClaimText({ kind: "special", stage: "mine", count: 23, mul: 1 + 0.1 * 23 })).toBe(
      "採掘スペシャル：採掘の機械23台で生産×3.3",
    );
    expect(specialChipText({ stage: "power", mul: 20, endsAt: 0 })).toBe("電力スペシャル ×20");
    expect(feverMul(2.25)).toBeLessThanOrEqual(2.3);
    expect(String(feverMul(1 + 0.1 * 13))).toBe("2.3");
  });
  it("keeps the old toasts for the other kinds", () => {
    for (const kind of ["frenzy", "drillRush", "lucky"] as const)
      expect(feverClaimText({ kind })).toBe(t(`fever.${kind}`));
  });
});
