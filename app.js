import { EXPERIMENT_CONFIG } from "./config/experiment.js?v=wave4-1";
import { getPreloadImages, getEnabledStimuli, shuffleStimuliForParticipant } from "./config/stimuli.js";
import { EVALUATION_KEYS, getSdQuestions } from "./config/scales.js?v=20260627-attention-checks";
import { CollectionPausedError, resolveAssignment } from "./logic/conditionAssignment.js?v=wave4-4";
import { buildSubmissionFiles } from "./logic/analysisExport.js?v=wave4-1";
import { submitFiles } from "./logic/submission.js";
import { summarizeExperimentRows } from "./logic/dataSummary.js?v=20260528-flow-validation";
import { selectStimuli } from "./logic/selection.js";
import { getTestScenarioId, isTestMode } from "./logic/testScenario.js";
import { createConsentTrial } from "./pages/consent.js?v=wave4-2";
import { createFinishTrial } from "./pages/finish.js?v=wave4-1";
import { createIntroTrial } from "./pages/intro.js?v=20260528-production-mode";
import { buildMatchingPlan, createMatchingLoop } from "./pages/matching.js?v=wave4-5";
import { createPreSdTimeline, createPostSdLoop } from "./pages/sdScale.js?v=20260627-attention-checks";
import { createWritingTrial } from "./pages/writing.js?v=wave4-2";

const { initJsPsych, jsPsychPreload, jsPsychCallFunction } = window;

function createCompletionCode(length = 10) {
  // クラウドワークス等で参加完了を照合するための短いコードを発行します。
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const randomValues = new Uint32Array(length);

  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(randomValues);
  } else {
    for (let index = 0; index < length; index += 1) {
      randomValues[index] = Math.floor(Math.random() * 4294967296);
    }
  }

  return Array.from(randomValues, (value) => characters[value % characters.length]).join("");
}

function renderAssignmentError(error) {
  if (error instanceof CollectionPausedError) {
    document.body.innerHTML = `
      <main class="instruction-card" id="collection-paused" role="status">
        <h1>参加用URLを確認しました</h1>
        <p class="lead">${error.message}</p>
        <p>研究担当者から開始の案内を受け取った後に、同じURLを開き直してください。</p>
      </main>`;
    return;
  }
  document.body.innerHTML = `
    <main class="instruction-card" id="assignment-error" role="alert">
      <h1>実験を開始できません</h1>
      <p class="lead"></p>
      <p>解決しない場合は、クラウドワークスのメッセージで研究担当者にお知らせください。</p>
    </main>`;
  document.querySelector("#assignment-error .lead").textContent =
    error.constructor === Error ? error.message : "通信環境と個別の参加用URLをご確認ください。";
}

function downloadCsv({ filename, csvData }) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", csvData], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function saveExperimentData(jsPsych, state) {
  const rows = jsPsych.data.get().values();
  const files = buildSubmissionFiles(rows, state);
  const { phaseCounts, validationErrors } = summarizeExperimentRows(rows, state);
  const valid = validationErrors.length === 0 && phaseCounts.consent === 1 &&
    phaseCounts.pre_sd === EXPERIMENT_CONFIG.prototypeStimulusCount &&
    phaseCounts.post_sd === EXPERIMENT_CONFIG.postSdLowScoreCount;
  const result = await submitFiles({
    files, config: EXPERIMENT_CONFIG.dataPipe, download: downloadCsv, valid,
  });
  state.downloadResponses = () => downloadCsv(files.responses);
  if (result.files.consent?.status === "failed") {
    state.downloadConsent = () => downloadCsv(files.consent);
  }
  return result;
}

export async function startExperiment() {
  const location = new URL(window.location.href);
  const { searchParams } = location;
  let conditionAssignment;
  try {
    conditionAssignment = await resolveAssignment({
      location,
      dataPipe: EXPERIMENT_CONFIG.dataPipe,
      allowTestMode: globalThis.EXPERIMENT_RUNTIME?.allowTestMode,
    });
  } catch (error) {
    renderAssignmentError(error);
    return;
  }
  const previewMode = searchParams.get("preview");
  const testMode = isTestMode(searchParams);
  const testScenarioId = testMode ? getTestScenarioId(searchParams) : null;
  const saveMode = previewMode ? "preview" : "datapipe";

  const activeStimuli = shuffleStimuliForParticipant(
    // 参加者ごとの固定順序で刺激を提示します。
    getEnabledStimuli(EXPERIMENT_CONFIG.prototypeStimulusCount),
    conditionAssignment.participantId
  );
  const preloadImages = getPreloadImages(EXPERIMENT_CONFIG.prototypeStimulusCount);
  const sdQuestions = getSdQuestions(EXPERIMENT_CONFIG.sdDisplayMode, {
    participantId: conditionAssignment.participantId,
  });

  const state = {
    // jsPsych trial 間で共有する実験状態です。選定結果や保存結果もここに集約します。
    subjectId: conditionAssignment.participantId,
    participantId: conditionAssignment.participantId,
    attemptId: crypto.randomUUID(),
    completionCode: createCompletionCode(),
    assignedCondition: conditionAssignment.condition,
    assignedConditionSource: conditionAssignment.source,
    assignedConditionIndex: conditionAssignment.conditionIndex ?? null,
    activeStimuli,
    preResults: [],
    highestRatedStimulus: null,
    targetStimulus: null,
    controlStimuli: [],
    postSdStimuli: [],
    postSdIndex: 0,
    matchingResponses: {
      pre_matching: [],
      post_matching: [],
    },
    matchingPlan: {
      pre_matching: {
        trials: [],
        index: 0,
      },
      post_matching: {
        trials: [],
        index: 0,
      },
    },
    previewMode,
    saveMode,
    testScenarioId,
  };

  const jsPsych = initJsPsych();
  if (testMode) window.experimentState = state;

  jsPsych.data.addProperties({
    subject_id: state.subjectId,
    participant_id: state.participantId,
    attempt_id: state.attemptId,
    completion_code: state.completionCode,
    condition_id: state.assignedCondition.id,
    condition_label: state.assignedCondition.label,
    condition_index: state.assignedConditionIndex,
    condition_source: state.assignedConditionSource,
    prototype_stimulus_count: EXPERIMENT_CONFIG.prototypeStimulusCount,
    sd_display_mode: EXPERIMENT_CONFIG.sdDisplayMode,
    data_pipe_environment: EXPERIMENT_CONFIG.dataPipe.environmentName,
    data_pipe_experiment_id: EXPERIMENT_CONFIG.dataPipe.experimentId,
    preview_mode: previewMode ?? "",
    save_mode: saveMode ?? "",
    test_scenario: testScenarioId ?? "",
  });

  function getTargetStimulus(experimentState) {
    return experimentState.targetStimulus ?? experimentState.activeStimuli[0];
  }

  function buildPreviewSelection(activeItems) {
    const baseScores = [2.0, 2.0, 3.2, 3.8, 4.4, 5.1];
    const mockPreResults = activeItems.map((stimulus, index) => ({
      id: stimulus.id,
      label: stimulus.label,
      imagePath: stimulus.imagePath,
      displayOrder: stimulus.displayOrder,
      evaluationScore: baseScores[index] ?? 5 + index,
    }));

    return selectStimuli(mockPreResults, {
      controlCount: EXPERIMENT_CONFIG.controlStimulusCount,
      lowScoreCount: EXPERIMENT_CONFIG.postSdLowScoreCount,
    });
  }

  function createEmptyMatchingPlan() {
    return {
      trials: [],
      index: 0,
    };
  }

  function resetMatchingState(experimentState) {
    experimentState.matchingResponses = {
      pre_matching: [],
      post_matching: [],
    };
    experimentState.matchingPlan = {
      pre_matching: createEmptyMatchingPlan(),
      post_matching: createEmptyMatchingPlan(),
    };
  }

  function assignSelectionState(experimentState, selection) {
    // pre-SD 後の選定結果を state に反映し、前後マッチングの試行計画を作ります。
    experimentState.preResults = selection.ranked;
    experimentState.highestRatedStimulus = selection.ranked[selection.ranked.length - 1] ?? null;
    experimentState.targetStimulus = selection.target;
    experimentState.controlStimuli = selection.controls;
    experimentState.postSdStimuli = selection.postSdStimuli;
    experimentState.postSdIndex = 0;
    resetMatchingState(experimentState);
    experimentState.matchingPlan.pre_matching = buildMatchingPlan({
      state: experimentState,
    });
    experimentState.matchingPlan.post_matching = buildMatchingPlan({
      state: experimentState,
    });
  }

  function setPreviewMatchingPlan(experimentState, phase) {
    experimentState.matchingResponses[phase] = [];
    experimentState.matchingPlan[phase] = buildMatchingPlan({
      state: experimentState,
      stimuli: [
        {
          stimulus: getTargetStimulus(experimentState),
          stimulusRole: "target",
        },
      ],
    });
  }

  function applyPreviewState(experimentState) {
    const selection = buildPreviewSelection(experimentState.activeStimuli);
    assignSelectionState(experimentState, selection);

  }

  function createDataSaveTrial() {
    return {
      type: jsPsychCallFunction,
      async: true,
      func: async (done) => {
        try {
          state.dataPipeSave = await saveExperimentData(jsPsych, state);
        } catch {
          state.dataPipeSave = { status: "error", validationError: true, files: {} };
        }
        if (testMode) window.dataPipeSaveResult = state.dataPipeSave;
        done();
      },
      data: { phase: "data_pipe_save" },
    };
  }

  function preloadTrial(message) {
    return {
      type: jsPsychPreload,
      images: preloadImages,
      message,
      max_load_time: 180000,
      error_message: `
        <main id="image-error" class="instruction-card" role="alert">
          <h1>画像を読み込めませんでした</h1>
          <p>まだデータは送信されていません。通信環境を確認して、このページを再読み込みしてください。</p>
          <p>繰り返す場合は、研究担当者にエラー番号 LOAD-IMAGE をお知らせください。</p>
        </main>`,
    };
  }

  function createNormalTimeline() {
    // 本番フロー: 同意、事前 SD、選定、マッチング、ライティング、保存、終了の順に実行します。
    return [
      preloadTrial("使用する画像を読み込んでいます..."),
      createConsentTrial(jsPsych),
      ...createPreSdTimeline({
        stimuli: activeStimuli,
        questions: sdQuestions,
        evaluationKeys: EVALUATION_KEYS,
        participantId: state.participantId,
      }),
      {
        type: jsPsychCallFunction,
        func: () => {
          const preResults = jsPsych.data
            // 事前 SD の回答行から、選定ロジックに必要な刺激情報と評価スコアを取り出します。
            .get()
            .filter({ phase: "pre_sd" })
            .values()
            .map((entry) => ({
              id: entry.stimulus_id,
              label: entry.stimulus_label,
              imagePath: entry.image_path,
              displayOrder: entry.display_order,
              evaluationScore: entry.evaluation_score,
            }));

          state.preResults = preResults;

          const selection = selectStimuli(preResults, {
            controlCount: EXPERIMENT_CONFIG.controlStimulusCount,
            lowScoreCount: EXPERIMENT_CONFIG.postSdLowScoreCount,
          });

          assignSelectionState(state, selection);

          jsPsych.data.addProperties({
            target_stimulus_id: selection.target?.id ?? null,
            control_stimulus_ids: selection.controls.map((stimulus) => stimulus.id).join(","),
            post_sd_stimulus_ids: selection.postSdStimuli.map((stimulus) => stimulus.id).join(","),
          });
        },
      },
      createMatchingLoop({
        state,
        phase: "pre_matching",
      }),
      createWritingTrial({ state }),
      createMatchingLoop({
        state,
        phase: "post_matching",
      }),
      createPostSdLoop({
        state,
        questions: sdQuestions,
        evaluationKeys: EVALUATION_KEYS,
      }),
      createDataSaveTrial(),
      createFinishTrial({ state }),
    ];
  }

  function createPreviewTimeline(mode) {
    // 画面単体確認用の短いタイムラインです。保存は行わず、選定状態はダミーで作ります。
    applyPreviewState(state);
    state.dataPipeSave = {
      status: "skipped",
      skipped: true,
      reason: "preview",
    };

    const previewStimulus = activeStimuli[0];
    const previewPostStimulus = state.postSdStimuli[0] ?? previewStimulus;
    state.postSdStimuli = [previewPostStimulus];
    state.postSdIndex = 0;

    const commonPreload = preloadTrial("プレビュー用の画像を読み込んでいます...");

    if (mode === "intro") {
      return [commonPreload, createIntroTrial()];
    }

    if (mode === "consent") {
      return [commonPreload, createConsentTrial(jsPsych)];
    }

    if (mode === "pre-sd") {
      return [
        commonPreload,
        ...createPreSdTimeline({
          stimuli: [previewStimulus],
          questions: sdQuestions,
          evaluationKeys: EVALUATION_KEYS,
          participantId: state.participantId,
        }),
      ];
    }

    if (mode === "pre-matching") {
      setPreviewMatchingPlan(state, "pre_matching");
      return [
        commonPreload,
        createMatchingLoop({
          state,
          phase: "pre_matching",
        }),
      ];
    }

    if (mode === "writing") {
      return [commonPreload, createWritingTrial({ state })];
    }

    if (mode === "post-matching") {
      setPreviewMatchingPlan(state, "post_matching");
      return [
        commonPreload,
        createMatchingLoop({
          state,
          phase: "post_matching",
        }),
      ];
    }

    if (mode === "post-sd") {
      return [
        commonPreload,
        createPostSdLoop({
          state,
          questions: sdQuestions,
          evaluationKeys: EVALUATION_KEYS,
        }),
      ];
    }

    if (mode === "finish") {
      return [commonPreload, createFinishTrial({ state })];
    }

    return [commonPreload, createIntroTrial()];
  }

  const timeline = previewMode ? createPreviewTimeline(previewMode) : createNormalTimeline();

  try {
    // jsPsych は body に表示領域を追加するため、起動中の案内はここで取り除く。
    document.getElementById("startup")?.remove();
    await jsPsych.run(timeline);
  } catch {
    // 同意直後の未送信と、回答開始後・送信後の停止を区別し、二重提出を避ける。
    const rows = jsPsych.data.get().values();
    const canRestart = !previewMode && !state.dataPipeSave &&
      rows.every(row => row.phase === "consent" || row.trial_type === "preload");
    const code = canRestart ? (rows.some(row => row.phase === "consent") ? "RUN-SD" : "RUN-START")
      : (state.dataPipeSave ? "RUN-FINISH" : "RUN-TASK");
    document.body.classList.remove("matching-page-mode");
    document.body.innerHTML = `
      <main id="experiment-error" class="instruction-card" role="alert">
        <h1>実験画面を表示できませんでした</h1>
        <p>${canRestart ? "まだデータは送信されていません。同じ参加用URLを開き直してください。"
          : "再度実験を行わず、研究担当者にご連絡ください。ダウンロード済みのファイルは保管してください。"}</p>
        <p>エラー番号 <strong>${code}</strong></p>
      </main>`;
  }
}
