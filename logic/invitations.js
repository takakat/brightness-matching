import { CONDITION_ORDER, EXPERIMENT_CONDITIONS } from "../config/conditions.js";

// 公開するのは招待ごとの照合値と群番号だけ。URLと参加者IDの対応表は非公開にする。
export const PARTICIPANT_ID_DOMAIN = "CAA_BM:participant:";

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function resolveInvitation({ token, manifest } = {}) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("招待URLを省略せずに開いてください。");
  }
  if (manifest?.version !== 1 || typeof manifest.test !== "boolean" ||
      !manifest.entries || typeof manifest.entries !== "object" || Array.isArray(manifest.entries)) {
    throw new Error("招待情報を読み込めませんでした。");
  }
  const key = await digest(token);
  const conditionIndex = Object.hasOwn(manifest.entries, key) ? manifest.entries[key] : undefined;
  if (!Number.isInteger(conditionIndex) || conditionIndex < 0 || conditionIndex >= CONDITION_ORDER.length) {
    throw new Error("この招待URLは無効です。配布された最新のURLを確認してください。");
  }
  const conditionId = CONDITION_ORDER[conditionIndex];
  const id = await digest(PARTICIPANT_ID_DOMAIN + token);
  return {
    participantId: (manifest.test ? "test_" : "bm_") + id.slice(0, 24),
    conditionIndex,
    conditionId,
    condition: EXPERIMENT_CONDITIONS[conditionId],
    source: "invite",
  };
}
