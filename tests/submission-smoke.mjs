import assert from "node:assert/strict";
import { submitFiles, uploadFile } from "../logic/submission.js";

const files = {
  consent: { filename: "consent_test_001.csv", csvData: "consent_signature\nTest User" },
  responses: { filename: "responses_test_001.csv", csvData: 'essay\n"テスト,回答"' },
};
const config = { saveData: true, experimentId: "DUMMY_ONLY", timeoutMs: 1000 };

// 全リクエストを手元で記録。uploadFile は例外を未確認として扱うため、照合はモックの外で行う。
function checkRequest({ url, options }, file) {
  assert.equal(url, "https://pipe.jspsych.org/api/data/");
  assert.equal(options.method, "POST");
  assert.equal(options.headers["Content-Type"], "application/json");
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(options.body), {
    experimentID: config.experimentId, filename: file.filename, data: file.csvData,
  });
}

for (const [status, error, expected] of [
  [201, null, "stored"], [202, null, "queued"],
  [400, "INVALID_DATA", "failed"], [400, "FILE_EXISTS", "unknown"],
  [400, "METADATA_ERROR", "unknown"], [500, "DATA_PERSIST_ERROR", "failed"],
  [500, "TOKEN_RESOLUTION_ERROR", "failed"], [500, "OTHER_ERROR", "unknown"],
  [200, null, "unknown"], [503, null, "unknown"],
  ["html", null, "unknown"], ["offline", null, "unknown"], ["timeout", null, "unknown"],
]) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (status === "offline") throw new TypeError("offline");
    if (status === "html") return new Response("<html>Error</html>", { status: 400 });
    if (status === "timeout") {
      return new Promise((_, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    }
    return Response.json({ error }, { status });
  };
  const result = await uploadFile(files.consent, { ...config, timeoutMs: 10 }, request);
  assert.deepEqual(result, { filename: files.consent.filename, status: expected }, String(error ?? status));
  assert.equal(calls.length, 1, "No automatic retry");
  checkRequest(calls[0], files.consent);
  assert.equal(calls[0].options.signal.aborted, status === "timeout");
}

async function submit({ valid = true, overrides = {}, blocked = false, consent = 201, responses = 201 }) {
  const events = [];
  const result = await submitFiles({
    files, config: { ...config, ...overrides }, valid,
    download(file) {
      events.push({ download: file });
      if (blocked) throw new Error("Downloads blocked");
    },
    async request(url, options) {
      events.push({ url, options });
      const status = JSON.parse(options.body).filename === files.consent.filename ? consent : responses;
      if (status === "offline") throw new TypeError("offline");
      return Response.json({ error: status === 400 ? "INVALID_DATA" : null }, { status });
    },
  });
  assert.deepEqual(events.shift(), { download: files.responses }, "Download only responses before either POST");
  return { result, requests: events };
}

for (const [options, overall, consent, responses] of [
  [{}, "saved", "stored", "stored"],
  [{ blocked: true, responses: 202 }, "saved", "stored", "queued"],
  [{ consent: 202, responses: 202 }, "saved", "queued", "queued"],
  [{ consent: 400 }, "error", "failed", "stored"],
  [{ responses: 400 }, "error", "stored", "failed"],
  [{ consent: "offline", responses: 202 }, "error", "unknown", "queued"],
  [{ consent: 400, responses: "offline" }, "error", "failed", "unknown"],
]) {
  const { result, requests } = await submit(options);
  assert.equal(requests.length, 2);
  for (const file of Object.values(files)) {
    checkRequest(requests.find(({ options }) => JSON.parse(options.body).filename === file.filename), file);
  }
  assert.deepEqual(result, {
    status: overall,
    files: {
      consent: { filename: files.consent.filename, status: consent },
      responses: { filename: files.responses.filename, status: responses },
    },
  });
}

for (const options of [
  { valid: false }, { valid: false, blocked: true },
  { overrides: { saveData: false } }, { overrides: { experimentId: "" } },
]) {
  const { result, requests } = await submit(options);
  assert.equal(requests.length, 0, "Do not upload incomplete or unconfigured submissions");
  assert.deepEqual(result, {
    status: "error", validationError: options.valid === false,
    files: { responses: { status: "unsent", filename: files.responses.filename } },
  });
}
console.log("PASS mocked upload statuses, timeout, download order, split outcomes and validation");
