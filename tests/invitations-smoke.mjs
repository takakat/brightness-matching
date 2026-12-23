import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONDITION_ORDER } from "../config/conditions.js";
import { resolveInvitation } from "../logic/invitations.js";
import { createInvitations } from "../scripts/invitations.mjs";

const baseUrl = "https://example.invalid/experiment/";
const { manifest, records } = createInvitations({ baseUrl, test: true });
assert.equal(records.length, 60);
assert.equal(new Set(records.map((r) => r.url)).size, 60);
assert.equal(new Set(records.map((r) => r.participantId)).size, 60);
assert.equal(Object.keys(manifest.entries).length, 60);
const publicText = JSON.stringify(manifest);
for (const condition of CONDITION_ORDER) {
  assert.equal(records.filter((r) => r.conditionId === condition).length, 20);
}
for (const row of records) {
  const url = new URL(row.url);
  assert.equal(url.search, "");
  assert.equal(url.hash, "#invite=" + row.token);
  assert.match(row.participantId, /^test_[0-9a-f]{24}$/);
  for (const value of [row.participantId, row.token, row.conditionId]) {
    assert(!publicText.includes(value));
  }
  const first = await resolveInvitation({ token: row.token, manifest });
  assert.equal(first.source, "invite");
  assert.equal(first.participantId, row.participantId);
  assert.equal(first.condition.id, row.conditionId);
  assert.equal(first.conditionId, CONDITION_ORDER[row.conditionIndex]);
  assert.equal(first.conditionIndex, row.conditionIndex);
  assert.deepEqual(await resolveInvitation({ token: row.token, manifest }), first);
}

for (const token of [null, undefined, 0, "", "unregistered", "0".repeat(43), records[0].token + "\n"]) {
  await assert.rejects(resolveInvitation({ token, manifest }));
}
for (const broken of [null, {}, { ...manifest, test: "true" }, { ...manifest, entries: [] }]) {
  await assert.rejects(resolveInvitation({ token: records[0].token, manifest: broken }));
}
for (const index of [null, -1, 3, "0", false]) {
  const entries = Object.fromEntries(Object.keys(manifest.entries).map((key) => [key, index]));
  await assert.rejects(resolveInvitation({ token: records[0].token, manifest: { ...manifest, entries } }));
}
for (const badUrl of ["http://example.invalid", baseUrl + "?condition=A", baseUrl + "#invite=bad"]) {
  assert.throws(() => createInvitations({ baseUrl: badUrl, test: true }));
}

const root = fs.realpathSync(os.tmpdir());
const sandbox = fs.mkdtempSync(path.join(root, "bm-invite-test-"));
const privateDir = path.join(sandbox, "private");
const ledger = path.join(privateDir, "invitations.csv");
const publicFile = path.join(sandbox, "invitations.json");
const cli = fileURLToPath(new URL("../scripts/invitations.mjs", import.meta.url));
const run = (command, args = [], ok = true, completed = [0, 0, 0]) => {
  const result = spawnSync(process.execPath, [
    cli, command, "--private-dir", privateDir, "--manifest", publicFile, ...args,
  ], { encoding: "utf8" });
  assert.equal(result.status, ok ? 0 : 1, result.stderr);
  if (ok) {
    const expected = { test: true, active: 3, counts: [1, 1, 1] };
    if (command === "verify") expected.completed = completed;
    assert.deepEqual(JSON.parse(result.stdout), expected);
  }
};

try {
  const options = ["--test", "--per-group", "1", "--base-url", baseUrl];
  run("create", options);
  run("verify");
  run("create", options, false);
  const csv = fs.readFileSync(ledger, "utf8");
  const lines = csv.split("\r\n");
  const retired = lines[1].split(",");
  const target = ["--participant-id", retired[1]];
  const token = retired[4].split("#invite=")[1];
  const completed = [0, 0, 0];
  completed[Number(retired[2])] = 1;
  for (const status of ["完了", "completed", "未着", "照合待ち"]) {
    fs.writeFileSync(ledger, csv.replace(lines[1], lines[1].slice(0, -5) + ",sent," + status + ",,,"));
    run("verify", [], true, ["完了", "completed"].includes(status) ? completed : [0, 0, 0]);
    run("replace", target, false);
  }
  const modified = csv.replace(lines[1], lines[1].slice(0, -5) + ',sent,,,,"辞退, ""例""\r\n再確認"');
  fs.writeFileSync(ledger, modified);
  run("replace", target);
  run("replace", target, false);
  run("verify");

  const next = JSON.parse(fs.readFileSync(publicFile, "utf8"));
  const changed = fs.readFileSync(ledger, "utf8");
  const backup = fs.readdirSync(privateDir).find((file) => file.endsWith(".bak"));
  assert.equal(fs.readFileSync(path.join(privateDir, backup), "utf8"), modified);
  assert(changed.includes(modified.split("\r\n").slice(1, 3).join("\r\n").replace(",active,", ",withdrawn,")));
  assert(changed.includes(lines[2]) && changed.includes(lines[3]));
  const replacement = changed.trimEnd().split("\r\n").at(-1).split(",");
  assert.equal(replacement[0], "4");
  assert.equal(replacement[5], "active");
  assert.equal(replacement[6], retired[1]);
  assert.notEqual(replacement[1], retired[1]);
  assert.notEqual(replacement[4], retired[4]);
  await assert.rejects(resolveInvitation({ token, manifest: next }));
  const active = await resolveInvitation({ token: replacement[4].split("#invite=")[1], manifest: next });
  assert.equal(active.participantId, replacement[1]);
  assert.equal(active.conditionId, retired[3]);

  for (const [line, status] of [[lines[2], "辞退"], [lines[3], "離脱"]]) {
    const current = fs.readFileSync(ledger, "utf8");
    fs.writeFileSync(ledger, current.replace(line, line.slice(0, -5) + ",sent," + status + ",,,"));
    run("replace", ["--participant-id", line.split(",")[1]]);
    run("verify");
  }
  const latest = fs.readFileSync(publicFile, "utf8");
  fs.writeFileSync(ledger, fs.readFileSync(ledger, "utf8").replace(replacement[1], "different"));
  run("verify", [], false);
  assert.equal(fs.readFileSync(publicFile, "utf8"), latest);
} finally {
  const resolved = fs.realpathSync(sandbox);
  assert.equal(path.dirname(resolved), root);
  assert.match(path.basename(resolved), /^bm-invite-test-[\w-]+$/);
  fs.rmSync(resolved, { recursive: true });
}
console.log("Invitation tests passed (60 test links, invalid links, completions, same-group replacement).");
