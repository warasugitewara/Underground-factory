import { describe, expect, it, vi } from "vite-plus/test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import liveSaves from "./__fixtures__/bf4feb4-saves.json";
import { HANDOFF_PREFIX, fromBase64Url, readHandoff, takeHandoff } from "./handoff";
import { encode } from "./serialize";
import { MAIN_SAVE_KEY } from "./storage";
import { importText } from "./transfer";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NEW_URL = "https://dig.warasugi.com/";
const T0 = 1_700_000_000_000;

/** 前の住所の公開版（bf4feb4）が localStorage に書いたセーブ。 */
const LIVE = liveSaves as unknown as Record<string, { text: string; state: GameState }>;

/** いまの版のセーブ（少し遊んだもの）。 */
function currentSave(): string {
  const g = new Game({ content: CONTENT, state: newGame(T0), rng: seededRng(7) });
  for (let i = 0; i < 200; i++) g.click();
  g.advance(T0 + 60_000);
  return encode(g.state, T0 + 60_000);
}

interface MovedPage {
  NEW_URL: string;
  findSave(storage: { getItem(k: string): string | null }): { key: string; text: string } | null;
  toBase64Url(text: string): string;
  handoffUrl(text: string): string;
}

/**
 * 旧サイトの「引っ越しました」のページ（deploy/github-pages-moved/moved.js）を、
 * scripts/deploy-pages-moved.sh と同じ置き換えをして読み込む。
 */
async function loadMovedPage(): Promise<MovedPage> {
  const src = readFileSync(join(ROOT, "deploy/github-pages-moved/moved.js"), "utf8")
    .replaceAll("__NEW_URL__", NEW_URL)
    .replaceAll("__HANDOFF__", "1")
    .replaceAll("__OLD_BASE__", "/Underground-factory/");
  expect(src).not.toMatch(/__[A-Z_]+__/);
  const dir = mkdtempSync(join(tmpdir(), "ugf-moved-"));
  try {
    const file = join(dir, "moved.mjs");
    writeFileSync(file, src);
    return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as MovedPage;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const storageOf = (m: Record<string, string>) => ({ getItem: (k: string) => m[k] ?? null });

describe("handoff from the old site (#ugf-import=)", () => {
  it("the old site's moved page hands over saves the game reads exactly", async () => {
    const moved = await loadMovedPage();
    expect(moved.NEW_URL).toBe(NEW_URL);
    const texts = [...Object.values(LIVE).map((x) => x.text), currentSave()];
    expect(texts.length).toBeGreaterThan(4);
    for (const text of texts) {
      // 旧サイトが localStorage から見つけ、ボタンの行き先にする URL
      const found = moved.findSave(storageOf({ [MAIN_SAVE_KEY]: text }));
      expect(found?.text).toBe(text);
      const url = new URL(moved.handoffUrl(found!.text));
      expect(url.origin + url.pathname).toBe(NEW_URL);
      expect(url.hash.startsWith(HANDOFF_PREFIX)).toBe(true);
      // 新しい住所が受け取ると、もとの文字列に戻り、ふだんの読み込みでそのまま読める
      const got = readHandoff(url.hash);
      expect(got).toEqual({ kind: "text", text });
      const a = importText(text);
      const b = importText(got.kind === "text" ? got.text : "");
      expect(a.ok && b.ok).toBe(true);
      if (a.ok && b.ok) expect(b.state).toEqual(a.state);
    }
  });

  it("round-trips any UTF-8 text and every padding length", async () => {
    const moved = await loadMovedPage();
    for (const s of [
      "",
      "a",
      "ab",
      "abc",
      "abcd",
      "地下工場🐈",
      '{"app":"x"}',
      "?/+=".repeat(50),
    ]) {
      const enc = moved.toBase64Url(s);
      expect(enc).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromBase64Url(enc)).toBe(s);
    }
  });

  it("ignores other hashes and reports a cut or altered value as broken", () => {
    expect(readHandoff("")).toEqual({ kind: "none" });
    expect(readHandoff("#guide")).toEqual({ kind: "none" });
    expect(readHandoff("#ugf-import")).toEqual({ kind: "none" });
    expect(readHandoff(HANDOFF_PREFIX)).toEqual({ kind: "broken" });
    expect(readHandoff(`${HANDOFF_PREFIX}abc*def`)).toEqual({ kind: "broken" });
    expect(readHandoff(`${HANDOFF_PREFIX}abcde`)).toEqual({ kind: "broken" }); // 長さが 4n+1
    expect(readHandoff(`${HANDOFF_PREFIX}_w`)).toEqual({ kind: "broken" }); // UTF-8 として読めない
  });

  it("a value that decodes but is not a save fails the usual import check", () => {
    const got = readHandoff(HANDOFF_PREFIX + btoa('{"app":"other"}').replace(/=+$/, ""));
    expect(got.kind).toBe("text");
    expect(importText(got.kind === "text" ? got.text : "").ok).toBe(false);
  });

  it("takes the value and removes it from the URL right away, keeping path and query", () => {
    const replaceState = vi.fn();
    const win = {
      location: { hash: `${HANDOFF_PREFIX}YWJj`, pathname: "/", search: "?x=1" },
      history: { replaceState },
    };
    expect(takeHandoff(win)).toEqual({ kind: "text", text: "abc" });
    expect(replaceState).toHaveBeenCalledWith(null, "", "/?x=1");

    // 読めない値も URL には残さない
    replaceState.mockClear();
    win.location.hash = `${HANDOFF_PREFIX}***`;
    expect(takeHandoff(win).kind).toBe("broken");
    expect(replaceState).toHaveBeenCalledOnce();

    // ほかの # には触らない
    replaceState.mockClear();
    win.location.hash = "#top";
    expect(takeHandoff(win).kind).toBe("none");
    expect(replaceState).not.toHaveBeenCalled();
  });
});
