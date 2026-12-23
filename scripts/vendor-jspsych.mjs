// npm ci 後に生成する。公開時は同梱物を使い、外部CDNにはアクセスしない。
import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (name) => readFile(new URL(name, root), "utf8");
const json = async (name) => JSON.parse(await read(name));
const check = process.argv[2] === "--check";
if (process.argv.length !== (check ? 3 : 2)) throw new Error("Usage: node scripts/vendor-jspsych.mjs [--check]");

const core = "8.2.1";
const plugins = "2.1.0";
const order = [
  "jspsych",
  "@jspsych/plugin-preload",
  "@jspsych/plugin-html-button-response",
  "@jspsych/plugin-survey-likert",
  "@jspsych/plugin-survey-text",
  "@jspsych/plugin-call-function",
  "@jspsych/plugin-html-keyboard-response",
];
const pkg = await json("package.json");
const lock = await json("package-lock.json");
const parts = ["/*! jsPsych and plugins. See NOTICE.txt for licenses and attribution. */"];
for (const name of order) {
  const version = name === "jspsych" ? core : plugins;
  const dir = "node_modules/" + name;
  const entry = await json(dir + "/package.json");
  if (entry.name !== name || entry.version !== version || entry.unpkg !== "dist/index.browser.min.js" ||
      entry.license !== "MIT" || pkg.devDependencies[name] !== version || lock.packages[dir]?.version !== version) {
    throw new Error("Unexpected browser dependency. Review version, entry and NOTICE.txt for " + name);
  }
  // 配布元の末尾のソースマップ参照だけを外し、スクリプト間をセミコロンで区切る。
  const source = await read(dir + "/" + entry.unpkg);
  parts.push("/* " + name + "@" + version + " */", source.replace(/\r?\n\/\/# sourceMappingURL=[^\n]*\n?$/, ""), ";");
}
const js = parts.join("\n") + "\n";
const css = await read("node_modules/jspsych/css/jspsych.css");
if (/sourceMappingURL/.test(js + css) || /@import\b|url\((?!data:)/.test(css)) {
  throw new Error("Unexpected external reference in browser assets");
}
const files = [
  ["vendor/jspsych-" + core + "-plugins-" + plugins + ".js", js],
  ["vendor/jspsych-" + core + ".css", css],
];
if (!check) await mkdir(new URL("vendor/", root), { recursive: true });
for (const [name, content] of files) {
  if (check) {
    // Windows で Git が改行を CRLF に変換した場合も許容する。
    if ((await read(name)).replaceAll("\r\n", "\n") !== content.replaceAll("\r\n", "\n")) {
      throw new Error("Outdated " + name + ". Run node scripts/vendor-jspsych.mjs.");
    }
  } else {
    await writeFile(new URL(name, root), content, "utf8");
  }
}
console.log((check ? "Verified" : "Generated") + " jsPsych " + core + " and six plugins " + plugins);
