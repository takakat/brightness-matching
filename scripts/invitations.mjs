// 実験担当者が手元で実行する。URLを含む台帳は公開リポジトリの外に置く。
import { createHash, randomBytes, randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { CONDITION_ORDER } from "../config/conditions.js";
import { PARTICIPANT_ID_DOMAIN } from "../logic/invitations.js";

const script = fileURLToPath(import.meta.url);
const project = path.resolve(path.dirname(script), "..");
const defaultManifest = path.join(project, "config", "invitations.json");
const headers = [
  "assignment_no", "participant_id", "condition_index", "condition_id", "url", "status", "replaces",
  "delivery_status", "completion_status", "consent_received", "responses_received", "notes",
];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const digest = (value) => createHash("sha256").update(value).digest("hex");

function validatedBaseUrl(raw) {
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  check((url.protocol === "https:" || (local && url.protocol === "http:")) &&
    !url.username && !url.password && !url.href.includes("#") && !url.href.includes("?"),
  "実験ページのURLを指定してください（HTTPSまたはlocalhost、クエリ・フラグメントなし）。");
  return url.href;
}

function makeRecord(baseUrl, conditionIndex, test, assignmentNo, token = randomBytes(32).toString("base64url")) {
  return {
    assignmentNo,
    participantId: (test ? "test_" : "bm_") + digest(PARTICIPANT_ID_DOMAIN + token).slice(0, 24),
    conditionIndex,
    conditionId: CONDITION_ORDER[conditionIndex],
    token,
    url: baseUrl + "#invite=" + token,
    status: "active",
    replaces: "",
    tracking: ["", "", "", "", ""],
  };
}

function completionStatus(row) {
  return row.tracking[1].trim().toLowerCase();
}

function buildManifest(records, test) {
  check(new Set(records.map((row) => row.participantId)).size === records.length,
    "重複した参加者IDがあります。");
  const active = records.filter((row) => row.status === "active");
  const counts = CONDITION_ORDER.map((_, i) => active.filter((row) => row.conditionIndex === i).length);
  check(counts[0] > 0 && counts.every((n) => n === counts[0]), "群ごとの有効な招待数が異なります。");
  // ハッシュ順に並べ、配布順や差し替えた枠の位置も公開しない。
  const pairs = active.map((row) => [digest(row.token), row.conditionIndex]).sort();
  return { version: 1, test, entries: Object.fromEntries(pairs) };
}

export function createInvitations({ baseUrl, perGroup = 20, test = false }) {
  const base = validatedBaseUrl(baseUrl);
  check(typeof test === "boolean" && Number.isSafeInteger(perGroup) && perGroup > 0,
    "招待人数の指定を確認してください。");
  const order = CONDITION_ORDER.flatMap((_, index) => Array(perGroup).fill(index));
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const records = order.map((index, i) => makeRecord(base, index, test, i + 1));
  return { manifest: buildManifest(records, test), records };
}

function serializeLedger(records) {
  const rows = records.map((r) => [
    r.assignmentNo, r.participantId, r.conditionIndex, r.conditionId, r.url, r.status, r.replaces, ...r.tracking,
  ]);
  const quote = (field) => /[",\r\n]/.test(field) ? '"' + field.replaceAll('"', '""') + '"' : field;
  return "\uFEFF" + [headers, ...rows].map((row) => row.map(quote).join(",") + "\r\n").join("");
}

// 配布担当者の記入した末尾5列を、カンマ・引用符・改行を含めて補充後にも引き継ぐ。
export function parseLedger(bytes, test) {
  const csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\r?\n?$/, "\n");
  const cells = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r?\n)/y;
  let fields = [];
  const rows = [];
  while (cells.lastIndex < csv.length) {
    const match = cells.exec(csv);
    check(match, "台帳のCSV形式が不正です。");
    fields.push(match[1]?.replaceAll('""', '"') ?? match[2]);
    if (match[3] !== ",") {
      check(fields.length === headers.length, "台帳の列数が異なります。");
      rows.push(fields);
      fields = [];
    }
  }
  check(isDeepStrictEqual(rows.shift(), headers) && rows.length, "招待台帳のヘッダーまたは行数が不正です。");
  const base = validatedBaseUrl(rows[0][4].split("#")[0]);
  const records = rows.map(([no, pid, index, condition, url, status, replaces, ...tracking]) => {
    const token = url.split("#invite=")[1];
    check(/^[A-Za-z0-9_-]{43}$/.test(token) && /^[012]$/.test(index), "URLまたは群番号が不正です。");
    const r = makeRecord(base, Number(index), test, Number(no), token);
    check(r.participantId === pid && r.conditionId === condition && r.url === url &&
      Number.isSafeInteger(r.assignmentNo) && r.assignmentNo > 0 && r.assignmentNo <= rows.length &&
      ["active", "withdrawn"].includes(status), "招待台帳のID・群・URL・状態が一致しません。");
    return { ...r, status, replaces, tracking };
  });
  check(new Set(records.map((r) => r.assignmentNo)).size === rows.length, "台帳に重複した枠番号があります。");
  return { records, base };
}

function ensurePrivateDirectory(raw, create) {
  check(raw, "非公開の保存先を --private-dir で指定してください。");
  const dir = path.resolve(raw);
  function assertOutside(candidate) {
    const rel = path.relative(fs.realpathSync(project), candidate);
    check(path.isAbsolute(rel) || rel === ".." || rel.startsWith(".." + path.sep),
      "非公開の台帳は実験リポジトリの外に保存してください。");
  }
  assertOutside(dir);
  if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const resolved = fs.realpathSync(dir);
  assertOutside(resolved);
  return resolved;
}

function encoded(manifest) {
  return JSON.stringify(manifest, null, 2) + "\n";
}

// 台帳は更新前の原本も保存。公開ファイルを切り替えるのは台帳の更新が成功してから。
function replaceFiles(ledger, manifestFile, before, records, manifest) {
  const suffix = "." + Date.now() + "-" + randomBytes(4).toString("hex");
  const backup = ledger + suffix + ".bak";
  const ledgerTemp = ledger + suffix + ".tmp";
  const manifestTemp = manifestFile + suffix + ".tmp";
  const options = { flag: "wx", mode: 0o600 };
  fs.writeFileSync(backup, before, options);
  fs.writeFileSync(ledgerTemp, serializeLedger(records), options);
  fs.writeFileSync(manifestTemp, encoded(manifest), { flag: "wx" });
  fs.renameSync(ledgerTemp, ledger);
  try {
    fs.renameSync(manifestTemp, manifestFile);
  } catch (error) {
    fs.copyFileSync(backup, ledger);
    throw error;
  }
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "base-url": { type: "string" }, "private-dir": { type: "string" },
      "participant-id": { type: "string" }, manifest: { type: "string" },
      "per-group": { type: "string" }, test: { type: "boolean" },
    },
  });
  const [command] = positionals;
  check(positionals.length === 1 && ["create", "replace", "verify"].includes(command),
    "create / replace / verify のいずれかを指定してください。");
  const file = path.resolve(values.manifest ?? defaultManifest);
  const dir = ensurePrivateDirectory(values["private-dir"], command === "create");
  const ledger = path.join(dir, "invitations.csv");
  let manifest;
  let completed;
  if (command === "create") {
    const test = values.test ?? false;
    const perGroup = Number(values["per-group"] ?? 20);
    check(test || perGroup === 20, "本番は各群20人です。");
    check(!test || path.relative(defaultManifest, file), "テストでは --manifest で別のファイルを指定してください。");
    check(!fs.existsSync(ledger) && !fs.existsSync(file), "台帳または公開マニフェストが既にあります。上書きしません。");
    const initial = createInvitations({ baseUrl: values["base-url"], perGroup, test });
    manifest = initial.manifest;
    fs.writeFileSync(ledger, serializeLedger(initial.records), { flag: "wx", mode: 0o600 });
    fs.writeFileSync(file, encoded(manifest), { flag: "wx" });
  } else {
    manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    check(typeof manifest.test === "boolean", "マニフェスト形式が不正です。");
    check(!values.test || manifest.test, "テスト用のマニフェストを指定してください。");
    const before = fs.readFileSync(ledger);
    const { records, base } = parseLedger(before, manifest.test);
    check(isDeepStrictEqual(buildManifest(records, manifest.test), manifest),
      "台帳と公開マニフェストが一致しません。");
    if (command === "replace") {
      const old = records.find((r) => r.participantId === values["participant-id"]);
      check(old?.status === "active", "有効な招待の参加者IDを指定してください。");
      check(["", "辞退", "離脱"].includes(completionStatus(old)),
        "補充できるのは completion_status が空欄・辞退・離脱の招待だけです。");
      old.status = "withdrawn";
      const next = makeRecord(base, old.conditionIndex, manifest.test, records.length + 1);
      next.replaces = old.participantId;
      records.push(next);
      manifest = buildManifest(records, manifest.test);
      replaceFiles(ledger, file, before, records, manifest);
    } else {
      const finished = records.filter((r) =>
        r.status === "active" && ["完了", "completed"].includes(completionStatus(r)));
      completed = CONDITION_ORDER.map((_, i) => finished.filter((r) => r.conditionIndex === i).length);
    }
  }
  const indexes = Object.values(manifest.entries);
  const counts = CONDITION_ORDER.map((_, i) => indexes.filter((n) => n === i).length);
  console.log(JSON.stringify({ test: manifest.test, active: indexes.length, counts, completed }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  try {
    main();
  } catch (error) {
    console.error("招待台帳の処理を中止しました。", error.message);
    process.exitCode = 1;
  }
}
