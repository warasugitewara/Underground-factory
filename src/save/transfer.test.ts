import { describe, it, expect } from "vite-plus/test";
import { exportFileName, toShareText, importText } from "./transfer";
import { encode } from "./serialize";
import { newGame } from "../core/state";

describe("transfer", () => {
  it("builds a file name", () => {
    expect(exportFileName(new Date(2026, 11, 9, 8, 5).getTime())).toBe(
      "underground-factory-20261209-0805.json",
    );
  });

  it("accepts both raw envelope json and base64 share text", () => {
    const s = newGame(1);
    s.achievements = ["地下にもぐる猫"];
    const ok = { ok: true, state: s, savedAt: 1, tab: null };
    expect(importText(encode(s, 1))).toEqual(ok);
    expect(importText(toShareText(s, 1))).toEqual(ok);
    expect(importText("  \n" + toShareText(s, 1) + "\n ")).toEqual(ok);
  });

  it("rejects malformed import", () => {
    for (const bad of ["", "null", '{"app":"x"}', "not base64 ###", "{}"])
      expect(importText(bad).ok).toBe(false);
  });
});
