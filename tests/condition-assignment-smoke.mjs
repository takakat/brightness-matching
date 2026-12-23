import assert from "node:assert/strict";
import { CollectionPausedError, resolveAssignment } from "../logic/conditionAssignment.js";
import { createInvitations } from "../scripts/invitations.mjs";

// 架空のホストを使い、照合表をメモリ上で返す。実験用の設定・招待台帳は読まない。
const baseUrl = "https://experiment.invalid/";
const local = "http://127.0.0.1:8080/";
const config = {
  environmentName: "production", saveData: true,
  useConditionAssignment: false, experimentId: "DUMMY_ONLY",
};
const testConfig = { ...config, environmentName: "test" };
const { manifest, records } = createInvitations({ baseUrl, perGroup: 1 });
const dummy = createInvitations({ baseUrl: local, perGroup: 1, test: true });
const hash = new URL(records[0].url).hash;
let current = manifest;
let requests = 0;
async function fetchManifest(path, options) {
  requests++;
  assert.equal(path, "./config/invitations.json");
  assert.equal(options.cache, "no-store");
  assert.ok(options.signal instanceof AbortSignal);
  return Response.json(current);
}

function assign(url, overrides = {}) {
  return resolveAssignment({
    location: new URL(url), dataPipe: config, allowTestMode: false, fetchManifest, ...overrides,
  });
}

const groups = ["counter_attitudinal", "objective_description_control", "irrelevant_control"];
for (const record of records) {
  const result = await assign(record.url);
  assert.equal(result.source, "invite");
  assert.equal(result.participantId, record.participantId);
  assert.equal(result.conditionIndex, record.conditionIndex);
  assert.equal(result.conditionId, groups[record.conditionIndex]);
  assert.equal(result.condition.id, result.conditionId);
  assert.deepEqual(await assign(record.url), result);
}
assert.equal(requests, 6);

// 募集開始前にも正しい招待と失効済みの招待を区別し、実験画面に進めない。
const paused = { dataPipe: { ...config, saveData: false } };
for (const record of records) {
  await assert.rejects(assign(record.url, paused), CollectionPausedError);
}
assert.equal(requests, 9);

// 前回の参加者を記憶していても、取り消されたURLを通してはならない。
current = { ...manifest, entries: {} };
await assert.rejects(assign(records[0].url), /招待URLは無効/);
await assert.rejects(assign(records[0].url, paused), /招待URLは無効/);
assert.equal(requests, 11);
await assert.rejects(assign(records[0].url, {
  fetchManifest: async () => new Response(null, { status: 503 }),
}), /通信環境/);
await assert.rejects(assign(records[0].url, {
  fetchManifest: async () => { throw new TypeError("offline"); },
}), /offline/);

requests = 0;
for (const suffix of [
  "", "#invite=short", hash + "&extra=1", "?invite=" + records[0].token,
  "?test=true" + hash, "?testScenario=flat_mid" + hash, "?condition=irrelevant_control" + hash,
  "?participant_id=new" + hash, "?save=download" + hash, "?preview=consent", "?preview=consent" + hash,
]) {
  await assert.rejects(assign(baseUrl + suffix, { allowTestMode: true }), /個別の参加用URL/);
}
for (const change of [
  { useConditionAssignment: true }, { experimentId: "" },
  { experimentId: "  " }, { environmentName: "test" }, { environmentName: "public" },
]) {
  await assert.rejects(assign(records[0].url, {
    dataPipe: { ...config, ...change }, allowTestMode: true,
  }), /受付を停止/);
}
for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
  const preview = await assign("http://" + host + "/?preview=writing&condition=irrelevant_control");
  assert.equal(preview.source, "preview");
  assert.equal(preview.participantId, "preview");
  assert.equal(preview.conditionIndex, 2);
}
await assert.rejects(assign(local + "?preview=writing&condition=invalid"), /群指定/);
await assert.rejects(assign(local + "?preview=writing" + hash), /個別の参加用URL/);
assert.equal(requests, 0, "Invalid configuration, URL overrides and preview must not fetch assignments");

// テストの自動入力はローカル、テスト設定、テスト用の照合表が揃う場合のみ。
const options = { dataPipe: testConfig, allowTestMode: true };
const query = "?test=true&testScenario=flat_mid";
const testHash = new URL(dummy.records[0].url).hash;
await assert.rejects(assign(baseUrl + query + testHash, options), /個別の参加用URL/);
await assert.rejects(assign(local + query + testHash, { dataPipe: testConfig }), /個別の参加用URL/);
await assert.rejects(assign(local + query + "&condition=irrelevant_control" + testHash, options), /個別の参加用URL/);
assert.equal(requests, 0);
current = manifest;
await assert.rejects(assign(local + query + hash, options), /設定を確認/);
current = dummy.manifest;
await assert.rejects(assign(baseUrl + testHash), /設定を確認/);
const result = await assign(local + query + testHash, options);
assert.equal(result.participantId, dummy.records[0].participantId);
assert.equal(result.conditionId, dummy.records[0].conditionId);
assert.equal(result.source, "invite");
// 公開環境での担当者確認。クエリによる上書きやテストと本番の同時開放を防ぐ。
current = manifest;
const rehearsal = createInvitations({ baseUrl, perGroup: 1, test: true });
const only = { ...config, environmentName: "live-check", checkManifest: rehearsal.manifest };
for (const r of rehearsal.records) {
  const checked = await assign(r.url, { dataPipe: only });
  assert.equal(checked.participantId, r.participantId);
  assert.equal(checked.conditionIndex, r.conditionIndex);
  assert.equal(checked.source, "invite");
  await assert.rejects(assign(r.url), /無効/);
  await assert.rejects(assign(r.url, { dataPipe: { ...only, saveData: false } }), CollectionPausedError);
  await assert.rejects(assign(r.url, { dataPipe: { ...only, checkManifest: manifest } }), CollectionPausedError);
  await assert.rejects(assign(r.url, { dataPipe: only, allowTestMode: true }), /停止/);
  await assert.rejects(assign(r.url.replace("#", "?test=true#"), { dataPipe: only }), /個別/);
}
for (const r of records) {
  await assert.rejects(assign(r.url, { dataPipe: only }), CollectionPausedError);
  await assert.rejects(assign(r.url, { dataPipe: { ...only, checkManifest: { ...manifest, test: true } } }), CollectionPausedError);
  await assert.rejects(assign(r.url, { dataPipe: { ...config, checkManifest: rehearsal.manifest } }), CollectionPausedError);
}
console.log("PASS invitation assignment, refresh, preview and researcher-only checks");
