import { CONSENT_TEXT } from "../config/experiment.js";

const statusText = {
  stored: "受理済み",
  queued: "受理済み（転送待ち）",
  failed: "送信失敗",
  unknown: "受理状況を確認できません",
  unsent: "未送信",
};

function renderReport(state) {
  const { status, files, validationError } = state.dataPipeSave;
  if (status === "skipped") return "<h1>終了画面のプレビュー</h1><p>データは送信されません。</p>";
  if (status === "saved") {
    return `
      <h1>実験は完了しました</h1>
      <p>ご参加ありがとうございました。クラウドワークスでは、次の<strong>完了コードだけ</strong>をご報告ください。氏名の記入やファイルの添付は不要です。</p>
      <div class="report-code">完了コード<strong id="completion-code">${state.completionCode}</strong></div>
    `;
  }
  return `
    <h1>研究担当者にご連絡ください</h1>
    <p>${validationError ? "記録を確認する必要があるため、データの送信を中止しました。" :
      "回答用と同意用の両方の受理を確認できませんでした。"}</p>
    <p>再度実験を行わず、次の問い合わせ番号をクラウドワークスのメッセージでお知らせください。研究担当者が到着状況を確認します。</p>
    <div class="report-code needs-check">問い合わせ番号<strong id="support-code">${state.attemptId.slice(0, 13)}</strong></div>
    ${files.consent?.status === "unknown" ?
      "<p><strong>同意記録の受理状況が分かるまで、この画面を閉じたり更新したりしないでください。</strong>閉じると同意記録を復元できない場合があります。</p>" : ""}
    <p>氏名は記入せず、ファイルは個別に依頼があった場合だけ、指定されたものをお送りください。</p>
  `;
}

function renderBackup(state) {
  const files = state.dataPipeSave.files;
  if (!files?.responses) return "";
  return `
    <section class="mini-panel backups">
      <h2>画面を閉じる前に</h2>
      <p>回答用CSVの自動ダウンロードを開始しました。保存先に次のファイルがあるか確認してください。見つからない場合は下のボタンから保存できます。</p>
      <div class="file-row">
        <div>回答用　${statusText[files.responses.status]}<code>${files.responses.filename}</code></div>
        <button type="button" class="jspsych-btn" id="download-responses">回答用を再保存</button>
      </div>
      ${files.consent ? `<div class="file-row">
        <div>同意用　${statusText[files.consent.status]}
          ${state.downloadConsent ? `<p><strong>氏名を含むファイルです。</strong>次のボタンで、ご本人だけが開ける場所に保存してください。</p>
            <code>${files.consent.filename}</code>` : ""}
        </div>
        ${state.downloadConsent ? '<button type="button" class="jspsych-btn" id="download-consent">同意用を保存</button>' : ""}
      </div>` : ""}
      <p>控えは検収が終わるまでご本人の手元で保管し、検収後に削除してください。</p>
    </section>
  `;
}

function renderDebriefing() {
  return `
    <div class="mini-panel" style="margin-bottom: 18px;">
      <h2>デブリーフィング</h2>
      <p class="lead" style="margin-bottom: 8px;">
        事前説明では「${CONSENT_TEXT.documentTitle}」とお伝えしましたが、実際には「自分の好みと異なる文章を書くことで、その対象への評価がどう変化するか（認知的不協和理論）」を調査する実験でした。<br>
        正確な結果を得るため、意図的な隠蔽（カバーストーリーの使用）があったことをお詫び申し上げます。
      </p>
    </div>
  `;
}

export function createFinishTrial({ state }) {
  return {
    type: window.jsPsychHtmlKeyboardResponse,
    stimulus: () => `
      <main class="finish-card">
        ${renderReport(state)}
        ${renderBackup(state)}
        ${renderDebriefing()}
      </main>`,
    on_load: () => {
      document.getElementById("download-responses")?.addEventListener("click", state.downloadResponses);
      document.getElementById("download-consent")?.addEventListener("click", state.downloadConsent);
    },
    choices: "NO_KEYS",
    data: { phase: "finish" },
  };
}
