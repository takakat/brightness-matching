// テストで保存した6ファイルだけを使う。単に実行した場合は検査のみ。
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { uploadFile } from "../logic/submission.js";
import "../runtime-config.js";

const { values, positionals } = parseArgs({
  allowPositionals: true, options: { "send-to": { type: "string" } },
});
if (positionals.length !== 1) throw new Error("架空の6ファイルがある専用フォルダを指定してください。");
const directory = path.resolve(positionals[0]);
const files = (await fs.readdir(directory)).filter((name) => name.endsWith(".csv"));
if (files.length !== 6) throw new Error("ダミー3組だけのフォルダが必要です。");
const synthetic = [];
const participants = new Set();
const groups = new Set();
for (const filename of files.sort()) {
  const match = /^(consent|responses)_(test_[a-f0-9]{24})_([a-f0-9-]{36})\.csv$/.exec(filename);
  if (!match) throw new Error("テスト用以外のファイルを検出しました。");
  const [, kind, participantId, attemptId] = match;
  const file = path.join(directory, filename);
  if (!(await fs.lstat(file)).isFile()) throw new Error("通常のファイルを指定してください。");
  const csvData = await fs.readFile(file, "utf8");
  if (/bm_[a-f0-9]{24}|#invite=/.test(csvData)) throw new Error("本番用のIDまたは招待URLを検出しました。");
  if (kind === "consent") {
    const lines = csvData.trimEnd().split(/\r?\n/);
    if (lines.length !== 2 || !lines[1].startsWith(participantId + "," + attemptId + ",") ||
        !lines[1].endsWith(",Test User,6,true") ||
        !files.includes(filename.replace("consent_", "responses_"))) {
      throw new Error("自動テストで作成した同意記録と対になった回答用ファイルが必要です。");
    }
    participants.add(participantId);
  } else {
    const header = csvData.split("\n", 1)[0].split(",");
    const first = csvData.split("\n", 2)[1].split(",");
    const field = (name) => first[header.indexOf(name)];
    if (csvData.includes("consent_signature") || csvData.includes("Test User") ||
        field("participant_id") !== participantId || field("attempt_id") !== attemptId ||
        field("data_pipe_environment") !== "test" || field("data_pipe_experiment_id") !== "LOCAL_TEST_ONLY" ||
        !csvData.includes("テスト用の文章です。".repeat(16))) {
      throw new Error("自動テストで作成した回答用ファイルが必要です。");
    }
    groups.add(field("condition_id"));
  }
  synthetic.push({ filename, csvData });
}
if (participants.size !== 3 || groups.size !== 3) throw new Error("各群1人ずつの3組が必要です。");
console.log("架空の3人分、計6ファイルを確認しました。");
const config = globalThis.EXPERIMENT_RUNTIME.dataPipe;
if (values["send-to"] === undefined) {
  console.log("確認のみ。送信していません。");
} else {
  if (!config.experimentId || values["send-to"] !== config.experimentId ||
      config.saveData !== false || config.useConditionAssignment !== false) {
    throw new Error("受付前の設定と新規実験のIDを照合してください。");
  }
  // 重複送信防止のため、通信を始める前に試験記録を作成する。
  const log = path.join(directory, "drive-test.jsonl");
  await fs.writeFile(log, JSON.stringify({ started: new Date(), experimentId: config.experimentId }) + "\n", { flag: "wx" });
  for (const file of synthetic) {
    const result = await uploadFile(file, config);
    await fs.appendFile(log, JSON.stringify(result) + "\n");
    console.log(result.filename, result.status);
    if (!["stored", "queued"].includes(result.status)) {
      throw new Error("試験送信を停止しました。再送せず管理画面とDriveを確認してください。");
    }
  }
  console.log("6件が受理されました。Driveでの到着と内容を別途確認してください。");
}
