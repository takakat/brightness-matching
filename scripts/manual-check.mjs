// 担当者自身が本番サイトで各群1回を試す準備。変更はローカルのみ。URLは一切出力しない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { parseLedger } from "./invitations.mjs";
import { resolveInvitation } from "../logic/invitations.js";
import "../runtime-config.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const [command, dir] = process.argv.slice(2);
const runtime = path.join(root, "runtime-config.js");
const index = path.join(root, "index.html");
const settings = globalThis.EXPERIMENT_RUNTIME;
const data = settings.dataPipe;
const off = 'environmentName: "production",';
const on = 'environmentName: "live-check",';
const read = p => fs.readFileSync(p, "utf8");
function requireState(ok, message) {
  if (!ok) throw new Error(message);
}

async function checkInvitations() {
  const { base, records } = parseLedger(fs.readFileSync(path.join(dir, "invitations.csv")), true);
  const check = JSON.parse(read(path.join(dir, "manifest.json")));
  const real = JSON.parse(read(path.join(root, "config/invitations.json")));
  requireState(base === "https://takakat.github.io/brightness-matching/" &&
    records.length === 3 && records.every(r => r.status === "active") &&
    check.version === 1 && check.test === true &&
    Object.keys(check).sort().join(",") === "entries,test,version" &&
    Object.values(check.entries).sort().join(",") === "0,1,2" &&
    Object.keys(check.entries).every(k => /^[0-9a-f]{64}$/.test(k) && !Object.hasOwn(real.entries, k)) &&
    new Set(records.map(r => r.conditionId)).size === 3, "本番と重複のない試験用台帳が各群1件ずつ必要です。");
  for (const r of records) {
    const result = await resolveInvitation({ token: r.token, manifest: check });
    requireState(r.participantId === result.participantId && r.conditionId === result.conditionId,
      "試験用の台帳と照合表が一致しません。");
  }
  return check;
}

async function main() {
  requireState((["verify", "enable"].includes(command) && dir) || (command === "disable" && !dir),
    "node scripts/manual-check.mjs verify|enable <試験用フォルダ> または disable");
  const check = command === "disable" ? null : await checkInvitations();
  if (command === "verify") {
    console.log("試験用3件、各群1件。本番との重複なし。設定変更なし。");
    return;
  }
  const opening = command === "enable";
  let source = read(runtime);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const original = read(index);
  const version = /\.\/runtime-config\.js\?v=[\w-]+"/;
  requireState(version.test(original) && settings.allowTestMode === false && data.useConditionAssignment === false,
    "実験設定が想定と異なります。");
  if (opening) {
    requireState(data.environmentName === "production" && data.saveData === false && !data.checkManifest &&
      source.includes(off) && source.includes("saveData: false,"), "通常の受付停止状態からのみ切り替えられます。");
    source = source.replace(off, on + eol + "    checkManifest: " + JSON.stringify(check) + ",")
      .replace("saveData: false,", "saveData: true,");
  } else {
    requireState(data.environmentName === "live-check" && data.checkManifest?.test === true &&
      source.includes(on) && source.includes("saveData: true,"), "本人試験の設定を確認してください。");
    source = source.replace(on, off).replace(/^    checkManifest: .+,\r?\n/m, "")
      .replace("saveData: true,", "saveData: false,");
  }
  const html = original.replace(version, './runtime-config.js?v=wave4-' + Date.now() + '"');
  const expected = { ...data, environmentName: opening ? "live-check" : "production", saveData: opening };
  if (opening) expected.checkManifest = check;
  else delete expected.checkManifest;
  // 書き込み前に、実際に読み込まれる設定が意図したものだけに変わったか確認する。
  await import("data:text/javascript;charset=utf-8," + encodeURIComponent(source));
  requireState(isDeepStrictEqual(globalThis.EXPERIMENT_RUNTIME, { ...settings, dataPipe: expected }),
    "変更した設定の確認に失敗しました。");
  fs.writeFileSync(runtime, source);
  fs.writeFileSync(index, html);
  console.log(opening ? "試験用3件のみ開始可能。本番60件は停止。" : "本人試験を解除。全件停止。");
  console.log("ローカルのみ変更。反映にはビルド確認と公開が必要です。DataPipeの受付は別に操作してください。");
}

main().catch(error => {
  console.error("操作中止", error instanceof SyntaxError ? "設定ファイルの形式を確認してください。" : error.message);
  process.exitCode = 1;
});
