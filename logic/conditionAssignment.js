import { CONDITION_ORDER, getConditionById } from "../config/conditions.js";
import { resolveInvitation } from "./invitations.js";

// 受付を閉じたままでも、配布用URLの有効性までは確認できる。
export class CollectionPausedError extends Error {
  constructor() {
    super("現在、実験の受付を停止しています。");
  }
}

// 本番では群・参加者ID・送信先の上書きを受け付けない。
// 画面単体のプレビューはローカルだけで利用でき、招待状は消費しない。
export async function resolveAssignment({ location, dataPipe, allowTestMode, fetchManifest = fetch }) {
  const { hash, searchParams, hostname } = location;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  const preview = searchParams.get("preview");
  if (local && preview && !hash) {
    const conditionId = searchParams.get("condition") ?? CONDITION_ORDER[0];
    if (!CONDITION_ORDER.includes(conditionId)) throw new Error("プレビューの群指定が不正です。");
    return {
      participantId: "preview", conditionId, conditionIndex: CONDITION_ORDER.indexOf(conditionId),
      condition: getConditionById(conditionId), source: "preview",
    };
  }

  const test = local && allowTestMode === true && dataPipe.environmentName === "test";
  if ([...searchParams.keys()].some((key) => !test || !["test", "testScenario"].includes(key)) ||
      !/^#invite=[A-Za-z0-9_-]{43}$/.test(hash)) {
    throw new Error("クラウドワークスでお送りした個別の参加用URLを、末尾まで含めて開いてください。");
  }
  const liveCheck = dataPipe.environmentName === "live-check";
  if (dataPipe.useConditionAssignment !== false ||
      typeof dataPipe.experimentId !== "string" || !dataPipe.experimentId.trim() ||
      (!test && !liveCheck && dataPipe.environmentName !== "production")) {
    throw new Error("現在、実験の受付を停止しています。");
  }

  // 公開動作確認用。試験専用の3件だけ開始し、配布用60件は引き続き停止する。
  if (liveCheck && dataPipe.saveData === true && dataPipe.checkManifest?.test === true) {
    const token = hash.slice("#invite=".length);
    const probe = await resolveInvitation({ token, manifest: dataPipe.checkManifest }).catch(() => null);
    if (probe) return probe;
  }

  // 補充時に旧URLの照合表を使わないよう、毎回最新の公開版を取得する。
  const response = await fetchManifest("./config/invitations.json", {
    cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("参加用URLを確認できませんでした。通信環境をご確認ください。");
  const manifest = await response.json();
  if (manifest.test !== test) throw new Error("参加用URLの設定を確認できませんでした。");
  const assignment = await resolveInvitation({ token: hash.slice("#invite=".length), manifest });
  if (liveCheck || dataPipe.saveData !== true) throw new CollectionPausedError();
  return assignment;
}
