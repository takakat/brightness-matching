const groups = ["CAA群", "ターゲット作品描写群", "別作品描写群"];
const screens = [
  ["consent", "同意"],
  ["sd", "SD評定"],
  ["matching", "マッチング"],
  ["writing", "記述"],
  ["finish", "終了"],
];

const publication = {
  legacy: ["公開版は旧版です。個別URLはまだ配布できません。",
    "GitHub Pagesでは以前の割付処理が動いており、個別URLの照合表は取得できませんでした（HTTP 404）。新版を公開後、割付と受付設定を再確認してください。"],
  unknown: ["公開版での動作は未確認です。", "配布前に公開版の割付と受付設定を確認してください。"],
  current: ["公開版のファイルは新版です。", "下記は手元で実施した試験です。配布前に公開版での動作と受付設定を確認してください。"],
};

// 配布URLやID、完了コード、自由記述、例外本文はレポートに展開しない。
function number(value) {
  return Number.isSafeInteger(value) && value >= 0 ? String(value) : "—";
}

const writing = ["最低評価の作品を推薦", "最低評価の作品を客観的に描写", "最高評価の別作品を客観的に描写"];

function screenLinks(record) {
  return screens.map(([file, name]) =>
    `<a href="screens/group-${number(record.group)}-${file}.png" aria-label="台帳${number(record.no)}番の${name}画面">${name}</a>`
  ).join("");
}

function resultRow(record) {
  const { no, group, ok, visual, rows, checks, matching, files, downloaded } = record;
  return `<tr${ok ? "" : ' class="review"'}>
    <th scope="row">${number(no).padStart(2, "0")}</th>
    <td>${groups[number(group)] ?? "不明"}</td>
    <td>${visual ? "マウス・キー" : "自動入力"}</td>
    <td>${number(rows)}</td><td>${number(checks)}</td><td>${number(matching)}</td>
    <td>${number(files)}</td><td>${downloaded ? "保存済" : "未確認"}</td>
    <td><strong>${ok ? "合格" : "要確認"}</strong></td>
  </tr>`;
}

export function renderInvitationReport({ testedAt, publicState, results }) {
  const records = [...results].sort((a, b) => a.no - b.no);
  const date = new Date(testedAt);
  const stamp = date.toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo", dateStyle: "long", timeStyle: "short",
  });
  const [heading, message] = Object.hasOwn(publication, publicState)
    ? publication[publicState] : publication.unknown;
  const passed = records.filter((r) => r.ok).length;
  const visual = records.filter((r) => r.visual).length;
  const groupRows = groups.map((label, index) => {
    const entries = records.filter((r) => r.group === index);
    const example = entries.find((r) => r.visual && r.ok);
    return `<section><h3>${label}</h3>
      <p>${writing[index]}</p>
      <p><b>${entries.filter((r) => r.ok).length} / ${entries.length}</b> 件合格</p>
      ${example ? `<p>台帳${number(example.no)}番の画面</p><div class="screens">${screenLinks(example)}</div>` : "<p>代表画面は未確認です。</p>"}
    </section>`;
  }).join("");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>第2実験　個別URLの動作確認</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f3f6f7;color:#152d3b;font:16px/1.7 "Yu Gothic UI","Meiryo",sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1120px;margin:auto;padding:36px clamp(14px,4vw,42px)}
header,.summary{display:flex;align-items:baseline;justify-content:space-between;gap:8px 24px;flex-wrap:wrap}
header,p,small{color:#415966}
header{font-size:.9rem;padding-bottom:10px;border-bottom:1px solid #9ab0ba}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(1.5rem,4vw,2rem);margin:22px 0 14px}
h2{font-size:1.24rem;margin:26px 0 8px}
h3{font-size:1.05rem}
p{font-size:.94rem}
aside{border-left:4px solid #ac5317;background:#fff2df;padding:14px 18px;color:#743200}
aside p{color:inherit;margin-top:4px}
.summary{justify-content:flex-start;margin:12px 0}
.summary b{font-size:1.65rem;color:#095d52}
.groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px;margin-top:16px}
section,.scroll{background:white;border:1px solid #ccdbe1;border-radius:10px}
section{padding:16px}
section b{color:#095d52;font-size:1.2rem}
section p+p{margin-top:12px;font-size:.85rem}
.screens{display:flex;gap:5px 12px;flex-wrap:wrap;font-size:.9rem}
a{color:#006169;text-underline-offset:4px;padding:3px 0}
a:focus-visible,.scroll:focus-visible{outline:3px solid #b3591b;outline-offset:3px}
.scroll{overflow:auto;margin-top:12px}
table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:center;font-size:.88rem}
th,td{padding:9px 10px;border-bottom:1px solid #e1eaee}
thead{background:#203f50;color:white}
th:nth-child(2),td:nth-child(2){text-align:left}
tbody tr:nth-child(even){background:#f5f9fa}
tbody strong{color:#095d52}
tbody tr:hover{background:#e4f3f1}
tbody tr.review,tbody tr.review strong{background:#fff1df;color:#872c00}
@media print{body{background:white;font-size:10pt}main{padding:0}.scroll{overflow:visible}table{font-size:9pt}thead{color:#152d3b}tr,section{break-inside:avoid}th,td{padding:4px}.groups{grid-template-columns:repeat(3,1fr)}}
</style>
</head>
<body>
<main>
<header><strong>第2実験　明るさマッチング・追加募集</strong><time datetime="${date.toISOString()}">${stamp}（日本時間）</time></header>
<h1>個別URLの動作確認</h1>
<aside><strong>${heading}</strong><p>${message}</p></aside>
<h2>新版を手元で検証した結果</h2>
<div class="summary"><span><b>${passed} / ${records.length}</b> 件合格</span><span>マウス・キー操作 ${visual}件</span><span>自動入力 ${records.length - visual}件</span></div>
<p>配布表のURLをそのまま使い、ブラウザ内で新版を読み込みました。試験中だけ送信処理を有効にし、DataPipeの応答を模擬しました。入力はすべて架空で、外部送信や本番の人数への加算はありません。</p>
<div class="groups">${groupRows}</div>
<h2>画面操作で確認した点</h2>
<p>代表3件は、同じ作品に最低評価、別の作品に最高評価を付けて比較しました。記述欄は空白を除く149字で進めず、150字で次に進めることを確認しました。マッチングに練習試行はありません。画面写真では、試験用の完了コードと参加者IDを含むファイル名をぼかしています。</p>
<p>この版では、再保存ボタンの文字色、記述課題を開いたときのスクロール位置、同意日の初期値を修正しました。日付は参加者の端末の現地日付です。</p>
<h2>配布前に確認する点</h2>
<p>同意画面の調査名は「芸術作品の見え方と印象形成に関する調査」です。終了画面が引用する事前説明の「言語表現と思考プロセスの研究」と表記が異なります。研究上の説明文は変更していません。</p>
<h2 id="all">台帳番号ごとの結果</h2>
<p id="guide">1人分の確認項目は、回答71行、注意チェック5件、マッチング前後各20試行、同意用と回答用のCSV各1件の模擬送信、回答用だけの自動保存です。表の「送信数」はブラウザ内で受け取った件数です。</p>
<div class="scroll" role="region" aria-labelledby="all" tabindex="0">
<table aria-labelledby="all" aria-describedby="guide">
<thead><tr>${["台帳番号","条件","操作","回答行","注意チェック","マッチング","送信数","回答用控え","判定"].map((name) => `<th scope="col">${name}</th>`).join("")}</tr></thead>
<tbody>${records.map(resultRow).join("\n")}</tbody>
</table>
</div>
</main>
</body>
</html>`;
}
