// 案内のページの見た目。色はゲームの HUD（src/ui/hud.css）と同じ。
// 見出しの下の地層の帯だけが目立つ飾りで、ほかは静かにしておく。

export const SITE_CSS = `
:root {
  --ground: #17140f;
  --panel: #221d16;
  --row: #2b241c;
  --line: #3a3127;
  --text: #efe6d8;
  --sub: #b4a792;
  --amber: #f2a33a;
  --amber-soft: #ffd08a;
  --amber-bg: #3a2c17;
  --teal: #4cc9c0;
  --teal-soft: #8fe3dc;
  --sky-top: #141a28;
  --sky-low: #24263a;
  --dot: "DotGothic16", "Zen Kaku Gothic New", monospace;
  color-scheme: dark;
}
* { box-sizing: border-box; }
html { background: var(--ground); }
body {
  margin: 0;
  color: var(--text);
  background: var(--ground);
  font-family: "Zen Kaku Gothic New", system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.85;
  -webkit-text-size-adjust: 100%;
}
a { color: var(--teal-soft); text-underline-offset: 3px; }
a:hover { color: #c4f2ee; }
:focus-visible { outline: 2px solid var(--amber-soft); outline-offset: 3px; border-radius: 4px; }
.skip {
  position: absolute; left: 12px; top: -48px; padding: 8px 12px;
  background: var(--amber); color: #1e1a14; border-radius: 6px; z-index: 2;
}
.skip:focus { top: 12px; }

/* 地上：夜空と地面のふち */
.surface {
  background: linear-gradient(var(--sky-top), var(--sky-low));
  border-bottom: 4px solid #6b4a2e;
}
.surface-inner {
  max-width: 46rem; margin: 0 auto; padding: 20px 20px 0;
  display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 20px;
}
.logo {
  font-family: var(--dot); font-size: 26px; line-height: 1.2; letter-spacing: 0.04em;
  color: var(--amber-soft); text-decoration: none; padding-bottom: 14px;
  text-shadow: 0 2px 0 #00000080;
}
.logo:hover { color: #ffe2b4; }
.play {
  display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; margin-bottom: 12px;
  background: var(--amber); color: #1e1a14; border-radius: 8px;
  font-weight: 700; text-decoration: none;
  box-shadow: 0 3px 0 #9c6420;
}
.play:hover { background: #ffb653; color: #1e1a14; }
.play:active { transform: translateY(2px); box-shadow: 0 1px 0 #9c6420; }

/* 地層の帯：ゲームの層の色を浅い順に重ねた断面 */
.strata { display: grid; }
.strata span { display: block; height: 7px; }
.strata span:nth-child(2n) { height: 5px; }

.site-nav { border-bottom: 1px solid var(--line); background: var(--panel); }
.site-nav ul {
  max-width: 46rem; margin: 0 auto; padding: 0 12px; list-style: none;
  display: flex; flex-wrap: wrap; gap: 0 4px;
}
.site-nav a {
  display: flex; align-items: center; min-height: 44px; padding: 0 10px;
  color: var(--sub); text-decoration: none; border-bottom: 3px solid transparent;
}
.site-nav a:hover { color: var(--text); }
.site-nav a[aria-current="page"] { color: var(--amber-soft); border-bottom-color: var(--amber); }

main { max-width: 46rem; margin: 0 auto; padding: 28px 20px 48px; }
h1 {
  font-family: var(--dot); font-weight: 400; font-size: 30px; line-height: 1.3;
  margin: 0 0 6px; color: var(--text);
}
.lead { color: var(--sub); margin: 0 0 28px; max-width: 38em; }
h2 {
  font-family: var(--dot); font-weight: 400; font-size: 21px; line-height: 1.4;
  color: var(--amber-soft); margin: 40px 0 10px; padding-top: 14px; border-top: 1px solid var(--line);
}
h3 { font-size: 17px; margin: 24px 0 6px; color: var(--text); }
p, ul, ol, dl, table { max-width: 38em; }
p { margin: 0 0 14px; }
ul, ol { padding-left: 1.4em; margin: 0 0 14px; }
li { margin: 4px 0; }
li::marker { color: var(--amber); }
strong { color: var(--amber-soft); font-weight: 700; }
code, kbd, .mono { font-family: var(--dot); }
kbd {
  display: inline-block; min-width: 1.8em; padding: 0 6px; text-align: center;
  border: 1px solid var(--line); border-bottom-width: 3px; border-radius: 6px;
  background: var(--row); font-size: 0.9em; line-height: 1.6;
}
code { background: var(--row); padding: 1px 6px; border-radius: 4px; font-size: 0.92em; word-break: break-all; }
.note {
  background: var(--panel); border-left: 3px solid var(--teal); padding: 12px 16px; border-radius: 0 8px 8px 0;
  margin: 0 0 16px; max-width: 38em;
}
.note p:last-child { margin-bottom: 0; }

/* 定義の並び（運営者情報など） */
dl.facts { display: grid; grid-template-columns: max-content 1fr; gap: 8px 20px; margin: 0 0 16px; }
dl.facts dt { color: var(--sub); }
dl.facts dd { margin: 0; }
@media (max-width: 520px) {
  dl.facts { grid-template-columns: 1fr; gap: 0; }
  dl.facts dd { margin-bottom: 10px; }
}

/* 表（端末に保存する情報など） */
.table-wrap { overflow-x: auto; margin: 0 0 16px; max-width: 38em; }
table { border-collapse: collapse; width: 100%; font-size: 15px; line-height: 1.6; }
th, td { text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid var(--line); }
th { color: var(--sub); font-weight: 400; }

/* 地層の並び（遊び方） */
ol.layers { list-style: none; padding: 0; }
ol.layers li {
  display: grid; grid-template-columns: 14px 7.5em 1fr; gap: 4px 12px; align-items: baseline;
  padding: 8px 0; border-bottom: 1px solid var(--line); margin: 0;
}
ol.layers .swatch { width: 14px; height: 14px; border-radius: 3px; align-self: center; }
ol.layers .depth { font-family: var(--dot); color: var(--sub); }
ol.layers .what { grid-column: 2 / -1; color: var(--sub); font-size: 15px; }
@media (min-width: 560px) { ol.layers .what { grid-column: auto; } ol.layers li { grid-template-columns: 14px 7.5em 7em 1fr; } }

/* 更新履歴 */
.release { margin: 0 0 22px; max-width: 38em; }
.release h3 { margin: 0 0 4px; display: flex; flex-wrap: wrap; gap: 0 12px; align-items: baseline; }
.release time { font-family: var(--dot); color: var(--amber); font-weight: 400; }
.release ul { margin: 0; }
.commits { list-style: none; padding: 0; }
.commit-day { margin: 0 0 14px; }
.commit-day > time { display: block; font-family: var(--dot); color: var(--sub); margin-bottom: 2px; }
.commits li.c {
  display: grid; grid-template-columns: 4.2em 1fr auto; gap: 8px; align-items: baseline;
  padding: 4px 0; font-size: 15px; line-height: 1.55; border-bottom: 1px dashed var(--line);
}
.kind { font-size: 12px; text-align: center; border-radius: 4px; padding: 0 4px; background: var(--row); color: var(--sub); }
.kind.feat { background: var(--amber-bg); color: var(--amber-soft); }
.kind.fix { background: #3d1d14; color: #ffc2ad; }
.kind.perf, .kind.balance { background: #173533; color: var(--teal-soft); }
.sha { font-family: var(--dot); font-size: 13px; }
.muted { color: var(--sub); font-size: 14px; }

footer { border-top: 1px solid var(--line); background: var(--panel); }
footer .inner {
  max-width: 46rem; margin: 0 auto; padding: 20px; color: var(--sub); font-size: 14px;
  display: flex; flex-wrap: wrap; gap: 6px 18px; justify-content: space-between;
}
footer ul { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; }
footer a { color: var(--sub); }
footer a:hover { color: var(--text); }

@media (max-width: 520px) {
  .logo { font-size: 22px; }
  h1 { font-size: 25px; }
  main { padding-top: 22px; }
}
`;
