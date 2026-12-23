// https://pipe.jspsych.org/docs/api — 202 は DataPipe が受理済み。再送しない。
export const DATA_ENDPOINT = "https://pipe.jspsych.org/api/data/";

export async function uploadFile(file, config, request = fetch) {
  const { filename, csvData } = file;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 20000);
  let status = "unknown";
  try {
    const response = await request(DATA_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experimentID: config.experimentId, filename, data: csvData }),
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status === 201) status = "stored";
    else if (response.status === 202) status = "queued";
    else if ([400, 500].includes(response.status)) {
      const { error } = await response.json();
      // 同名ファイルの存在や自動復旧中の状態は未着と断定しない。
      if (response.status === 400 && !["FILE_EXISTS", "METADATA_ERROR"].includes(error) ||
          error === "DATA_PERSIST_ERROR" || error === "TOKEN_RESOLUTION_ERROR") {
        status = "failed";
      }
    }
  } catch {
    // 通信断・応答なしでは受理された可能性が残るため、自動再送しない。
  } finally {
    clearTimeout(timeout);
  }
  return { filename, status };
}

export async function submitFiles({ files, config, download, valid, request }) {
  // 送信より先に回答の保存を促す。ダウンロード制限があっても送信は続ける。
  try {
    download(files.responses);
  } catch {
    // 終了画面からも回答用ファイルを保存できる。
  }
  if (!valid || !config.saveData || !config.experimentId) {
    return {
      status: "error", validationError: !valid,
      files: { responses: { status: "unsent", filename: files.responses.filename } },
    };
  }
  const [consent, responses] = await Promise.all([
    uploadFile(files.consent, config, request),
    uploadFile(files.responses, config, request),
  ]);
  const accepted = [consent, responses].every((file) => ["stored", "queued"].includes(file.status));
  return { status: accepted ? "saved" : "error", files: { consent, responses } };
}
