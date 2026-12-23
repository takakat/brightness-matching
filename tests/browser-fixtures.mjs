import assert from "node:assert/strict";
import fs from "node:fs/promises";

// テスト用。固定した依存パッケージを読み込み、CDNへの通信を不要にする。
export const cdn = new Map();
for (const name of [
  "jspsych", "@jspsych/plugin-preload", "@jspsych/plugin-html-button-response",
  "@jspsych/plugin-survey-likert", "@jspsych/plugin-survey-text",
  "@jspsych/plugin-call-function", "@jspsych/plugin-html-keyboard-response",
]) {
  const root = new URL("../node_modules/" + name + "/", import.meta.url);
  const pkg = JSON.parse(await fs.readFile(new URL("package.json", root), "utf8"));
  const url = "https://unpkg.com/" + name + "@" + pkg.version;
  const body = await fs.readFile(new URL(pkg.unpkg, root));
  cdn.set(url, { contentType: "application/javascript", body });
  if (name === "jspsych") {
    const css = await fs.readFile(new URL("css/jspsych.css", root));
    cdn.set(url + "/css/jspsych.css", { contentType: "text/css", body: css });
  }
}

export function parseCsv(csv) {
  const text = csv.replace(/^\uFEFF/, "").replace(/\r?\n?$/, "\n");
  const cells = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r?\n)/y;
  const rows = [];
  let fields = [];
  while (cells.lastIndex < text.length) {
    const match = cells.exec(text);
    assert.ok(match, "Malformed CSV");
    fields.push(match[1]?.replaceAll('""', '"') ?? match[2]);
    if (match[3] !== ",") {
      rows.push(fields);
      fields = [];
    }
  }
  const names = rows.shift();
  assert.equal(new Set(names).size, names.length);
  return rows.map((values) => {
    assert.equal(values.length, names.length);
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  });
}
