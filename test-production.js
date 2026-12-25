// ローカル限定。招待、設定、DataPipe はナビゲーション前に差し替える。
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import puppeteer from "puppeteer";
import { parseCsv } from "./tests/browser-fixtures.mjs";
import { createInvitations } from "./scripts/invitations.mjs";

const base = new URL(process.env.TEST_BASE_URL ?? "http://127.0.0.1:8080/");
assert.ok(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname) &&
  !base.username && !base.password && !base.search && !base.hash,
"TEST_BASE_URL must point to a local HTTP server (localhost or 127.0.0.1).");

const { manifest, records } = createInvitations({ baseUrl: base.href, perGroup: 1, test: true });
// 本番相当の1件にも、毎回このプロセスでのみ有効な招待とダミーの送信先を使う。
const participantInvites = createInvitations({ baseUrl: base.href, perGroup: 1, test: false });
const scenarios = {
  counter_attitudinal: "strict_ascending",
  objective_description_control: "tie_blocks",
  irrelevant_control: "flat_mid",
};
assert.deepEqual(records.map((r) => r.conditionId).sort(), Object.keys(scenarios).sort());
const runtime = {
  allowTestMode: true,
  dataPipe: {
    environmentName: "test", useConditionAssignment: false, saveData: true,
    experimentId: "LOCAL_TEST_ONLY", timeoutMs: 1500,
  },
};
const participantRuntime = {
  allowTestMode: false,
  dataPipe: { ...runtime.dataPipe, environmentName: "production" },
};
const checkRuntime = {
  allowTestMode: false,
  dataPipe: { ...runtime.dataPipe, environmentName: "live-check", checkManifest: manifest },
};
const essay = 'ダミー回答, "引用符" と改行を含む。\n' + "テスト用の文章です。".repeat(16);
const status = { 201: "stored", 202: "queued", 400: "failed", offline: "unknown", timeout: "unknown" };

async function intercept(request, test, uploads) {
  const url = new URL(request.url());
  const method = request.method();
  // 唯一の実通信は指定したローカルサーバーへの GET。転送先も個別に検査する。
  if (method === "GET" && url.origin === base.origin && url.protocol === "http:") {
    if (test.cold && url.pathname.endsWith("/config/stimuli.js") && !url.search) {
      // プレビューでのみ事前読み込みを省き、初回表示まで画像の返却を保留する。
      return request.respond({
        contentType: "application/javascript",
        body: 'export * from "./stimuli.js?original"; export const getPreloadImages = () => [];',
      });
    }
    if (test.cold && url.pathname.endsWith(".jpg")) return;
    if (test.fault === "LOAD-APP" && url.pathname.endsWith("/pages/sdScale.js")) return request.abort();
    if (test.fault === "LOAD-STYLE" && url.pathname.endsWith("/styles.css")) return request.abort();
    if (test.fault === "LOAD-IMAGE" && url.pathname.endsWith("/stimulus_001.jpg")) return request.abort();
    if (url.pathname.includes("/vendor/") && url.pathname.endsWith(".js") && test.fault) {
      if (test.fault === "LOAD-CORE") return request.abort();
      const injections = {
        "LOAD-SD": "window.jsPsychSurveyLikert = undefined;",
        "RUN-SD": "window.jsPsychSurveyLikert.prototype.trial = () => { throw new Error('test'); };",
      };
      if (injections[test.fault]) {
        const source = await fs.readFile(new URL("." + url.pathname, import.meta.url), "utf8");
        return request.respond({ contentType: "application/javascript", body: source + "\n" + injections[test.fault] });
      }
    }
    if (url.pathname.endsWith("/runtime-config.js")) {
      return request.respond({
        contentType: "application/javascript",
        body: "globalThis.EXPERIMENT_RUNTIME = " + JSON.stringify(test.check ? checkRuntime : test.manual ? participantRuntime : runtime) + ";",
      });
    }
    if (url.pathname.endsWith("/config/invitations.json")) {
      const entries = test.manual ? participantInvites.manifest : manifest;
      return request.respond({ contentType: "application/json", body: JSON.stringify(entries) });
    }
    return request.continue();
  }
  if (method === "GET" && ["blob:", "data:"].includes(url.protocol)) return request.continue();

  assert.equal(url.href, "https://pipe.jspsych.org/api/data/", "Unexpected request to " + url.origin);
  const headers = {
    "access-control-allow-origin": base.origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
  };
  if (method === "OPTIONS") return request.respond({ status: 204, headers });
  assert.equal(method, "POST");
  assert.ok(test.record, "Invalid invitation initiated a submission");
  const body = JSON.parse(request.postData() ?? await request.fetchPostData());
  assert.equal(body.experimentID, runtime.dataPipe.experimentId);
  assert.deepEqual(Object.keys(body).sort(), ["data", "experimentID", "filename"]);
  const kind = body.filename.split("_")[0];
  assert.ok(["consent", "responses"].includes(kind));
  assert.ok(!uploads.has(kind), "Duplicate upload: " + kind);
  uploads.set(kind, body);
  const outcome = test[kind];
  if (outcome === "offline") return request.abort("internetdisconnected");
  if (outcome === "timeout") return; // AbortController でアプリ自身が中止するまで保留。
  return request.respond({
    status: outcome, headers, contentType: "application/json",
    body: JSON.stringify(outcome === 400 ? { error: "INVALID_DATA" } : { message: "OK" }),
  });
}

// DOM から通常と同じ入力とボタン操作をする。マッチングは1段階調整し、各試行を1回だけ送る。
async function completeTrials(page, manualInput = false) {
  await page.waitForFunction((writing, manual) => {
    // 同意から終了まで、jsPsych の表示領域の外にも準備画面を残さない。
    if (document.getElementById("startup")) throw new Error("Startup screen still present during experiment");
    if (document.querySelector(".finish-card")) return manual || Boolean(window.dataPipeSaveResult);
    const button = document.querySelector(
      "#consent-submit-button, #jspsych-survey-likert-next, #jspsych-survey-text-next, " +
      "#jspsych-html-button-response-btngroup button"
    );
    if (!button || button.dataset.clicked) return false;
    const radios = document.querySelectorAll("input[type=radio]");
    if (manual && radios.length) {
      if ([...radios].some((r) => r.checked)) throw new Error("SD answers were preselected");
      for (const radio of radios) {
        if (radio.value === "10") radio.click();
      }
    }
    if (radios.length && new Set([...radios].map((r) => r.name)).size !==
        document.querySelectorAll("input[type=radio]:checked").length) return false;
    if (document.querySelector(".matching-shell")) {
      const image = document.querySelector("img.matching-stimulus");
      const patch = document.querySelector("#comparison-patch");
      if (!image || !patch) throw new Error("Missing matching stimulus");
      if (!image.complete || button.disabled) return false;
      if (!image.naturalWidth || !image.naturalHeight) throw new Error("Matching artwork failed to load");

      // 初回も含めて検査する。正方形の img とパッチが同寸でも、絵の左右や上下に
      // 余白が入ることがあるため、元の縦横比で収まる絵そのものの寸法と照合する。
      const box = image.getBoundingClientRect();
      const gray = patch.getBoundingClientRect();
      const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      if (scale <= 0 || [box, gray].some(rect =>
        Math.abs(rect.width - width) >= 1 || Math.abs(rect.height - height) >= 1
      )) {
        throw new Error(`Matching size mismatch: artwork ${width}x${height}, image ${box.width}x${box.height}, patch ${gray.width}x${gray.height}`);
      }
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    }
    const textarea = document.querySelector("textarea");
    if (textarea) {
      if (manual && (textarea.value || !button.disabled)) throw new Error("Writing trial was prefilled or unlocked");
      textarea.value = writing;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (button.disabled) return false;
    button.dataset.clicked = "true";
    button.click();
    return false;
  }, { polling: 20, timeout: 40000 }, essay, manualInput);
}

function checkCsv(uploads, record, manual = false) {
  assert.deepEqual([...uploads.keys()].sort(), ["consent", "responses"]);
  const consentRows = parseCsv(uploads.get("consent").data);
  const rows = parseCsv(uploads.get("responses").data);
  assert.equal(consentRows.length, 1);
  const [consent] = consentRows;
  assert.equal(consent.consent_signature, "Test User");
  assert.ok(consent.consent_date);
  assert.equal(consent.consent_agreed_count, "6");
  assert.equal(consent.consent_complete, "true");
  assert.equal(consent.participant_id, record.participantId);
  assert.match(consent.attempt_id, /^[A-Za-z0-9_-]+$/);
  assert.ok(!Object.hasOwn(consent, "completion_code") && !Object.hasOwn(consent, "essay"));
  assert.doesNotMatch(uploads.get("responses").data, /Test User|consent_signature/);
  for (const [kind, upload] of uploads) {
    assert.equal(upload.filename, [kind, record.participantId, consent.attempt_id].join("_") + ".csv");
    assert.ok(!upload.data.includes(record.token));
  }
  assert.equal(rows.length, 71);
  const phases = { pre_sd: 20, pre_matching: 20, writing: 1, post_matching: 20, post_sd: 10 };
  assert.deepEqual(rows.map((r) => r.phase), Object.entries(phases).flatMap(([name, n]) => Array(n).fill(name)));
  const code = rows[0].completion_code;
  assert.ok(code && !uploads.get("consent").data.includes(code));
  for (const row of rows) {
    assert.equal(row.participant_id, record.participantId);
    assert.equal(row.attempt_id, consent.attempt_id);
    assert.equal(row.condition_id, record.conditionId);
    assert.equal(row.condition_index, String(record.conditionIndex));
    assert.equal(row.completion_code, code);
    assert.equal(row.consent_age, "30");
    assert.equal(row.consent_gender, "prefer_not_to_say");
    if (row.phase.endsWith("_matching")) {
      assert.equal(Number(row.matching_adjustment_count), 1);
      assert.equal(Number(row.matching_delta_from_initial), 1);
      assert.equal(Number(row.matching_value), Number(row.matching_initial_value) + 1);
    }
  }
  const checks = rows.filter((r) => r.attention_check_present === "true");
  assert.equal(checks.length, 5);
  assert.ok(checks.every((r) => r.attention_check_passed === "true"));
  const writing = rows.find((r) => r.phase === "writing");
  assert.equal(writing.essay, essay);
  const other = record.conditionId === "irrelevant_control";
  // 手入力相当では全作品を10点にするので、同点規則により最小IDが選ばれる。
  const target = !manual && record.conditionId === "counter_attitudinal" ? "stimulus_020" : "stimulus_001";
  assert.equal(writing.selected_target_stimulus_id, target);
  assert.equal(writing.stimulus_id, other ? "stimulus_020" : target);
  assert.equal(writing.writing_task_stimulus_role, other ? "non_target" : "target");
  return code;
}

async function checkDownload(directory, upload, completed) {
  const file = path.join(directory, upload.filename);
  const deadline = Date.now() + 20000;
  // Chrome が一時ファイルを確定した後で内容を照合する。
  while (Date.now() < deadline && !completed.length) await sleep(50);
  assert.equal(completed.shift(), upload.filename, "Unexpected or missing download");
  assert.deepEqual(await fs.readdir(directory), [upload.filename], "Expected exactly one download");
  const bytes = await fs.readFile(file, "utf8");
  assert.ok(bytes.replace(/^\uFEFF/, "") === upload.data.replace(/^\uFEFF/, ""), "Incomplete or altered CSV");
  await fs.unlink(file); // 再保存による自動連番を防ぐ。今回生成したテスト用ファイルのみ。
}

async function checkFinish(page, test, uploads, directory, completed) {
  const view = await page.evaluate(() => ({
    save: window.dataPipeSaveResult,
    code: document.querySelector("#completion-code")?.innerText.trim() ?? null,
    support: document.querySelector("#support-code")?.innerText.trim() ?? null,
    consentButton: Boolean(document.querySelector("button#download-consent")),
    labelsVisible: Array.from(document.querySelectorAll(".backups button")).every(button => {
      const style = getComputedStyle(button);
      return button.innerText.trim() && style.color !== style.backgroundColor;
    }),
    text: document.body.innerText,
  }));
  const accepted = [test.consent, test.responses].every((outcome) => [201, 202].includes(outcome));
  assert.ok(view.labelsVisible, "Backup buttons must be readable");
  assert.equal(view.save.status, accepted ? "saved" : "error");
  const code = checkCsv(uploads, test.record);
  for (const [kind, body] of uploads) {
    assert.equal(view.save.files[kind].filename, body.filename);
    assert.equal(view.save.files[kind].status, status[test[kind]]);
  }
  if (accepted) {
    assert.equal(view.code, code);
    assert.equal(view.support, null);
  } else {
    assert.equal(view.code, null);
    assert.ok(view.support && !view.text.includes(code));
  }

  // 同意記録を自動ダウンロードしない。明示的な失敗時にだけ本人のクリックで保存する。
  assert.equal(view.consentButton, status[test.consent] === "failed");
  await checkDownload(directory, uploads.get("responses"), completed);
  await page.click("#download-responses");
  await checkDownload(directory, uploads.get("responses"), completed);
  if (view.consentButton) {
    await page.click("#download-consent");
    await checkDownload(directory, uploads.get("consent"), completed);
  }
}

async function runExperiment(page, test, uploads, directory, completed) {
  const url = new URL(test.record.url);
  url.searchParams.set("test", "true");
  url.searchParams.set("testScenario", scenarios[test.record.conditionId]);
  await page.goto(url.href);
  await page.waitForSelector("#consent-submit-button");
  const assignment = () => page.evaluate(() => ({
    id: window.experimentState.participantId,
    condition: window.experimentState.assignedCondition.id,
    order: window.experimentState.activeStimuli.map((item) => item.id),
  }));
  const first = await assignment();
  assert.equal(first.id, test.record.participantId);
  assert.equal(first.condition, test.record.conditionId);
  if (test.normal) {
    await page.reload();
    await page.waitForSelector("#consent-submit-button");
    assert.deepEqual(await assignment(), first);
  }
  assert.equal(uploads.size, 0);
  try {
    await completeTrials(page);
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      element: document.querySelector(".jspsych-content")?.firstElementChild?.id,
      buttons: [...document.querySelectorAll("button, input[type=submit]")].map((b) => [b.id, b.disabled, b.dataset.clicked]),
      checked: document.querySelectorAll("input[type=radio]:checked").length,
      writing: document.querySelector("textarea")?.value.length,
      match: document.querySelector(".matching-shell") != null,
    }));
    throw new Error("Trial did not advance " + JSON.stringify(diagnostic), { cause: error });
  }
  await checkFinish(page, test, uploads, directory, completed);
}

async function startWithFault(page, test, uploads, directory) {
  const fault = test.fault;
  await page.goto(test.record.url);
  if (fault === "RUN-SD") {
    await fillParticipantConsent(page, uploads);
    await page.click("#consent-submit-button");
  }
  const warning = await page.waitForSelector("#startup-error, #experiment-error, #image-error", {visible:true});
  const text = await warning.evaluate(el => el.innerText);
  assert.ok(text.includes(fault) && text.includes("まだデータは送信されていません"));
  assert.ok(!text.includes(test.record.token) && !text.includes("Test User"));
  assert.equal(await page.$("#consent-submit-button, input, textarea, .sd-image"), null);
  assert.equal(uploads.size, 0);
  assert.deepEqual(await fs.readdir(directory), []);
  if (fault === "LOAD-SD") {
    test.fault = null;
    await Promise.all([page.waitForNavigation(), page.click("#startup-error button")]);
    assert.ok(page.url() === test.record.url);
    await fillParticipantConsent(page, uploads);
    await page.click("#consent-submit-button");
    await page.waitForSelector("img.sd-image", {visible:true});
    assert.equal(await page.$$eval("input[type=radio]:checked", all => all.length), 0);
    assert.equal(uploads.size, 0);
  }
}

async function runParticipant(page, test, uploads, directory, completed) {
  assert.equal(new URL(test.record.url).search, "");
  if (test.check) {
    const real = participantInvites.records.find(r => r.conditionIndex === test.record.conditionIndex);
    await page.goto(real.url);
    await page.waitForSelector("#collection-paused", {visible:true});
    assert.equal(await page.$("input,button,textarea"), null);
    await page.goto("about:blank");
  }
  await page.goto(test.record.url);
  await fillParticipantConsent(page, uploads);
  await completeTrials(page, true);
  await checkParticipant(page, test, uploads, directory, completed);
}

async function fillParticipantConsent(page, uploads) {
  await page.waitForSelector("#consent-submit-button");
  const initial = await page.evaluate(() => ({
    query: location.search,
    debug: "experimentState" in window,
    checks: [...document.querySelectorAll("[data-consent-index]")].map((el) => el.checked),
    fields: ["age", "gender", "signature"].map((name) => document.querySelector("#consent-" + name + "-input").value),
    disabled: document.querySelector("#consent-submit-button").disabled,
  }));
  assert.deepEqual(initial, {
    query: "", debug: false, checks: Array(6).fill(false), fields: ["", "", ""], disabled: true,
  });
  for (const checkbox of await page.$$("[data-consent-index]")) await checkbox.click();
  await page.type("#consent-age-input", "30");
  await page.select("#consent-gender-input", "prefer_not_to_say");
  assert.ok(await page.$eval("#consent-submit-button", (button) => button.disabled));
  await page.type("#consent-signature-input", "Test User");
  assert.equal(uploads.size, 0);
}

async function checkParticipant(page, test, uploads, directory, completed) {
  const code = checkCsv(uploads, test.record, true);
  const rows = parseCsv(uploads.get("responses").data);
  assert.ok(rows.every((row) => row.data_pipe_environment === (test.check ? "live-check" : "production") && row.condition_source === "invite"));
  for (const row of rows.filter((r) => r.phase.endsWith("_sd"))) {
    assert.equal(row.evaluation_score, "10");
    assert.equal(row.brightness_score, "10");
  }
  assert.equal(await page.evaluate(() => "experimentState" in window || "dataPipeSaveResult" in window), false);
  assert.equal(await page.$eval("#completion-code", (el) => el.innerText.trim()), code);
  assert.equal(await page.$("#support-code, #download-consent"), null);
  await checkDownload(directory, uploads.get("responses"), completed);
  assert.equal(completed.length, 0);
}

async function rejectInvitations(page, uploads, directory) {
  for (const hash of ["", "#invite=invalid", "#invite=" + "A".repeat(43)]) {
    await page.goto(base.href + hash);
    await page.waitForSelector("#assignment-error", { visible: true });
    assert.equal(await page.$("#consent-submit-button"), null);
    assert.equal(await page.evaluate(() => Boolean(window.experimentState)), false);
    // ハッシュのみを変えてもページを再読み込みしないため、空のページを挟む。
    await page.goto("about:blank");
  }
  assert.equal(uploads.size, 0);
  assert.deepEqual(await fs.readdir(directory), []);
}

async function checkFirstMatching(page, uploads) {
  for (const phase of ["pre", "post"]) {
    const pending = page.waitForRequest(r => new URL(r.url()).pathname.endsWith(".jpg"));
    await page.goto(base.href + "?preview=" + phase + "-matching", { waitUntil: "domcontentloaded" });
    const request = await pending;
    await page.waitForSelector("img.matching-stimulus");
    const next = "#jspsych-html-button-response-btngroup button";
    assert.equal(await page.$("#startup"), null);
    assert.ok(await page.$eval(next, b => b.disabled));
    for (const selector of ["img.matching-stimulus", "#comparison-patch"]) {
      assert.equal(await page.$eval(selector, el => getComputedStyle(el).visibility), "hidden");
    }
    if (phase === "post") {
      await request.abort();
      await page.waitForSelector('[role="alert"]', { visible: true });
      assert.ok(await page.$eval('[role="alert"]', el => el.innerText.includes("MATCH-IMAGE")));
      assert.ok(await page.$eval(next, b => b.disabled));
      continue;
    }
    // 縦長の絵を使い、初回だけ正方形の枠が残る不具合を検出する。
    const body = await fs.readFile(new URL("./assets/stimuli/stimulus_002.jpg", import.meta.url));
    await request.respond({ contentType: "image/jpeg", body });
    await page.waitForSelector("#comparison-patch", { visible: true });
    assert.ok(await page.$eval("img.matching-stimulus", img => {
      const left = img.getBoundingClientRect();
      const right = document.querySelector("#comparison-patch").getBoundingClientRect();
      return left.width < left.height && Math.abs(left.height * img.naturalWidth / img.naturalHeight - left.width) < 0.1 &&
        left.width === right.width && left.height === right.height && left.top === right.top;
    }));
    assert.equal(await page.$eval(next, b => b.disabled), false);
  }
  assert.equal(uploads.size, 0);
}

async function runCase(browser, test) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "brightness-e2e-"));
  const context = await browser.createBrowserContext();
  const completed = [];
  downloadQueues.set(directory, completed);
  await session.send("Browser.setDownloadBehavior", {
    behavior: "allow", downloadPath: directory, browserContextId: context.id, eventsEnabled: true,
  });
  const uploads = new Map();
  const errors = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.setBypassServiceWorker(true);
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", async (request) => {
      try {
        await intercept(request, test, uploads);
      } catch (error) {
        errors.push(error);
        if (!request.isInterceptResolutionHandled()) await request.abort().catch(() => {});
      }
    });
    if (test.record || test.cold) page.on("pageerror", (error) => errors.push(error));
    if (test.cold) {
      await checkFirstMatching(page, uploads);
    } else if (test.record) {
      const run = test.fault ? startWithFault : test.manual ? runParticipant : runExperiment;
      await run(page, test, uploads, directory, completed);
    } else {
      await rejectInvitations(page, uploads, directory);
    }
    if (errors.length) throw errors[0];
    console.log("PASS", test.label);
    return test.normal ? [...uploads.values()] : [];
  } catch (error) {
    throw new Error("Failed: " + test.label, { cause: errors[0] ?? error });
  } finally {
    downloadQueues.delete(directory);
    await context.close();
    // このケースだけの一時フォルダ。保存先や既存の結果フォルダは削除しない。
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith("brightness-e2e-"));
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

const tests = [
  { label: "first matching with delayed or missing artwork", cold: true },
  { label: "missing, malformed and unknown invitations" },
  ...["LOAD-CORE", "LOAD-SD", "LOAD-STYLE", "LOAD-APP", "LOAD-IMAGE", "RUN-SD"].map(fault => ({
    label: "startup " + fault, fault, manual: true, record: participantInvites.records[0],
  })),
  ...records.map(record => ({
    label: "researcher-only, no prefill " + record.conditionId,
    check: true, manual: true, record, consent: 201, responses: 201,
  })),
  ...records.map((record) => ({
    label: record.conditionId + " + reload", record, consent: 201, responses: 201, normal: true,
  })),
  ...[[202, 202], [400, 201], [201, 400], [400, 400], ["offline", "offline"], ["timeout", 201]]
    .map(([consent, responses]) => ({
      label: "consent " + consent + ", responses " + responses, record: records[0], consent, responses,
    })),
  {
    label: "participant URL without query + manual entry", manual: true, consent: 201, responses: 201,
    record: participantInvites.records.find((r) => r.conditionId === "objective_description_control"),
  },
];

const browser = await puppeteer.launch({
  headless: true,
  args: [
    "--no-proxy-server", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
  ],
});
const session = await browser.target().createCDPSession();
const names = new Map();
const downloadQueues = new Map();
session.on("Browser.downloadWillBegin", ({ guid, suggestedFilename }) => {
  names.set(guid, suggestedFilename);
});
session.on("Browser.downloadProgress", ({ guid, state, filePath }) => {
  if (state === "completed" && filePath && downloadQueues.has(path.dirname(filePath))) {
    downloadQueues.get(path.dirname(filePath)).push(names.get(guid));
  }
});
const captures = [];
try {
  for (let i = 0; i < tests.length; i += 3) {
    const batch = await Promise.allSettled(tests.slice(i, i + 3).map((test) => runCase(browser, test)));
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      captures.push(...result.value);
    }
  }
} finally {
  await browser.close();
}

// 明示時のみ、全試験合格後に通常成功3群のダミーCSVを保存。送信や上書きは行わない。
if (process.env.TEST_CAPTURE_DIR) {
  const output = path.resolve(process.env.TEST_CAPTURE_DIR);
  assert.equal(captures.length, 6);
  await fs.mkdir(output, { recursive: true });
  for (const { filename, data } of captures) {
    await fs.writeFile(path.join(output, filename), data, { flag: "wx" });
  }
}
console.log("Local integration tests passed. Bundled jsPsych, mock DataPipe, no external requests.");
