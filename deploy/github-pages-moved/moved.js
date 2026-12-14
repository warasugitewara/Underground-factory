// 旧サイト（GitHub Pages）に置く「引っ越しました」ページの中身。
// 旧サイトと同じオリジン（warasugitewara.github.io）で動くので、旧サイトのセーブ（localStorage）を読める。
// 新しいサイトは別のオリジンなので、そのままではセーブが見えない。ここで書き出して持って行ってもらう。
// scripts/deploy-pages-moved.sh が __NEW_URL__ と __HANDOFF__ を置き換えて配る。

export const NEW_URL = "__NEW_URL__";
/** "1" のとき、新しいサイトへ #ugf-import= でセーブを渡す（新しいサイトが対応してから使う）。 */
export const HANDOFF = "__HANDOFF__" === "1";
export const OLD_BASE = "/Underground-factory/";
const KEYS = ["ugf.save.main", "ugf.save.prev"];

/** 旧サイトのセーブ（封筒の JSON 文字列）を探す。読めなければ null。中身の検証は新しいサイトの読み込みに任せる。 */
export function findSave(storage) {
  for (const key of KEYS) {
    try {
      const text = storage.getItem(key);
      if (!text) continue;
      const env = JSON.parse(text);
      if (env && env.app === "underground-factory" && typeof env.data === "string") {
        return { key, text, savedAt: typeof env.savedAt === "number" ? env.savedAt : null };
      }
    } catch {
      // 壊れていれば次の控えを見る
    }
  }
  return null;
}

/** 旧サイトのパス（/Underground-factory/guide/ など）を新しいサイトの同じ場所にする。 */
export function targetFor(pathname, search, hash) {
  const rest = pathname.startsWith(OLD_BASE) ? pathname.slice(OLD_BASE.length) : "";
  return NEW_URL + rest + search + hash;
}

/** UTF-8 の文字列を base64url（= なし）にする。 */
export function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function handoffUrl(text) {
  return NEW_URL + "#ugf-import=" + toBase64Url(text);
}

function pad(n) {
  return String(n).padStart(2, "0");
}

export function fileName(now) {
  const d = new Date(now);
  return `underground-factory-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

export function start(doc, win) {
  const save = findSave(win.localStorage);
  const target = targetFor(win.location.pathname, win.location.search, win.location.hash);
  for (const a of doc.querySelectorAll("a[data-new]")) a.href = target;
  if (!save) {
    // セーブが無い人（初めて来た人や検索から来た人）は、そのまま新しい場所へ
    win.location.replace(target);
    return;
  }
  doc.getElementById("has-save").hidden = false;
  doc.getElementById("saved-at").textContent = save.savedAt
    ? new Date(save.savedAt).toLocaleString("ja-JP")
    : "不明";
  const box = doc.getElementById("save-text");
  box.value = save.text;

  const status = doc.getElementById("status");
  doc.getElementById("copy").addEventListener("click", async () => {
    try {
      await win.navigator.clipboard.writeText(save.text);
      status.textContent = "コピーしました。新しい場所の「セーブを読み込む」に貼り付けてください。";
    } catch {
      box.focus();
      box.select();
      status.textContent = "コピーできませんでした。枠の中を全部選んでコピーしてください。";
    }
  });
  doc.getElementById("download").addEventListener("click", () => {
    const blob = new Blob([save.text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement("a");
    a.href = url;
    a.download = fileName(Date.now());
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent =
      "ファイルに保存しました。新しい場所の「セーブを読み込む」でこのファイルを選んでください。";
  });
  const go = doc.getElementById("handoff");
  if (HANDOFF) {
    go.hidden = false;
    go.href = handoffUrl(save.text);
  }
}
