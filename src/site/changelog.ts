// 更新履歴：人が書く日本語のざっくり版（CHANGELOG.md）と、git の記録（GitHub のコミット）。
// どちらもビルドのときに HTML にする。ページを開いた人の端末から GitHub に問い合わせることはしない
// （公開している版より新しい、まだ出していない変更が載ってしまうため）。
import { REPO_URL, escapeHtml } from "./site";

export interface Release {
  /** YYYY-MM-DD */
  date: string;
  title: string;
  items: string[];
}

const DATE_RE = /^##\s+(\d{4}-\d{2}-\d{2})\s*(.*)$/;

/**
 * CHANGELOG.md を読む。書き方：
 *   ## 2026-12-13 見出し（見出しは省略可）
 *   - 変わったこと
 * 「##」と「- 」以外の行（説明・空行・HTML のコメント）は飛ばす。「- 」の続きの行は、前の項目につなげる。
 */
export function parseSummary(md: string): Release[] {
  const out: Release[] = [];
  let cur: Release | null = null;
  let inComment = false;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (inComment) {
      if (line.includes("-->")) inComment = false;
      continue;
    }
    if (line.trimStart().startsWith("<!--")) {
      if (!line.includes("-->")) inComment = true;
      continue;
    }
    const d = DATE_RE.exec(line);
    if (d) {
      cur = { date: d[1]!, title: d[2]!.trim(), items: [] };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) cur.items.push(item[1]!.trim());
    else if (/^\s{2,}\S/.test(raw) && cur.items.length > 0) {
      cur.items[cur.items.length - 1] += line.trim();
    }
  }
  return out;
}

/** 項目の中の `**強調**` と `コード` だけを HTML にする（ほかはそのまま文字として出す）。 */
export function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

export type CommitKind = "feat" | "fix" | "perf" | "balance" | "refactor" | "other";

export interface Commit {
  sha: string;
  date: string;
  subject: string;
  kind: CommitKind;
}

export const KIND_LABEL: Record<CommitKind, string> = {
  feat: "追加",
  fix: "修正",
  perf: "軽量化",
  balance: "調整",
  refactor: "整理",
  other: "変更",
};

/** 遊ぶ人に関係しない記録（文書・テストだけ・道具・取り込み）は更新履歴に出さない。 */
const SKIP = [
  /^(docs|test|tests|chore|ci|style|build|e2e)(\(.*?\))?!?:/i,
  /^Merge\b/,
  /^Revert "?(docs|test)/i,
  /^決定事項メモ/,
  /^README\b/,
  /確かめるテスト|テストを足す$/,
  /^Check saves\b/,
  /^Fix .* comment\b/i,
];

const KIND_RE = /^(feat|fix|perf|balance|refactor)(\([^)]*\))?!?:\s*/i;

/** `git log --format=%H%x1f%ad%x1f%s --date=short` の出力を、表に出すコミットの並びにする。 */
export function parseGitLog(text: string, limit = 60): Commit[] {
  const out: Commit[] = [];
  for (const line of text.split("\n")) {
    const [sha, date, ...rest] = line.split("\x1f");
    const subject = rest.join("\x1f").trim();
    if (!sha || !date || !subject || !/^[0-9a-f]{7,40}$/.test(sha)) continue;
    if (SKIP.some((r) => r.test(subject))) continue;
    const m = KIND_RE.exec(subject);
    const kind = (m ? m[1]!.toLowerCase() : "other") as CommitKind;
    out.push({ sha, date, subject: m ? subject.slice(m[0].length) : subject, kind });
    if (out.length >= limit) break;
  }
  return out;
}

export interface ChangelogInput {
  releases: Release[];
  /** git が読めなかったら null。 */
  commits: Commit[] | null;
  /** ビルドした版（短いコミット）。分からなければ null。 */
  head: string | null;
}

function jaDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

function renderReleases(releases: Release[]): string {
  if (releases.length === 0) return `<p class="muted">まだ書かれていません。</p>`;
  return releases
    .map(
      (r) => `<section class="release">
  <h3><time datetime="${r.date}">${jaDate(r.date)}</time>${r.title ? `<span>${escapeHtml(r.title)}</span>` : ""}</h3>
  <ul>${r.items.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>
</section>`,
    )
    .join("\n");
}

function renderCommits(commits: Commit[]): string {
  const days = new Map<string, Commit[]>();
  for (const c of commits) {
    const list = days.get(c.date) ?? [];
    list.push(c);
    days.set(c.date, list);
  }
  return [...days]
    .map(
      ([date, list]) => `<div class="commit-day">
  <time datetime="${date}">${jaDate(date)}</time>
  <ul class="commits">${list
    .map(
      (c) =>
        `<li class="c"><span class="kind ${c.kind}">${KIND_LABEL[c.kind]}</span><span>${escapeHtml(c.subject)}</span><a class="sha" href="${REPO_URL}/commit/${c.sha}" aria-label="GitHub でコミット ${c.sha.slice(0, 7)} を見る">${c.sha.slice(0, 7)}</a></li>`,
    )
    .join("")}</ul>
</div>`,
    )
    .join("\n");
}

export function renderChangelogBody(input: ChangelogInput): string {
  const git =
    input.commits && input.commits.length > 0
      ? `${renderCommits(input.commits)}
<p><a href="${REPO_URL}/commits/main">GitHub ですべての記録を見る</a></p>`
      : `<p class="muted">このページを作ったときに開発の記録を読めませんでした。<a href="${REPO_URL}/commits/main">GitHub の記録</a>で見られます。</p>`;
  return `<p>大きな変更は「ざっくり版」に日本語でまとめています。細かい修正まで知りたいときは、下の「開発の記録」を見てください。</p>
<h2 id="summary">ざっくり版</h2>
${renderReleases(input.releases)}
<h2 id="commits">開発の記録（GitHub）</h2>
<p>ソースコードは <a href="${REPO_URL}">GitHub</a> で公開しています。いま公開している版${input.head ? `（<a class="sha" href="${REPO_URL}/commit/${input.head}">${input.head.slice(0, 7)}</a>）` : ""}までのコミットのうち、遊びに関わるものを新しい順に載せています。説明はコミットの文面のままなので、英語のものもあります。</p>
${git}`;
}
