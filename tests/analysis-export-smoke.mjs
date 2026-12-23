import assert from "node:assert/strict";

import {
  ANALYSIS_CSV_COLUMNS,
  buildSubmissionFiles,
  buildAnalysisRows,
} from "../logic/analysisExport.js";

const rows = [
  {
    phase: "consent",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "full",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    trial_type: "html-button-response",
    trial_index: 2,
    time_elapsed: 1200,
    rt: 700,
    consent_date: "2026-05-28",
    consent_gender: "female",
    consent_age: 25,
    consent_signature: '試験, "名前"',
    consent_agreed_count: 4,
    consent_complete: true,
  },
  {
    phase: "pre_sd",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "full",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_020",
    stimulus_label: "Stimulus 020",
    display_order: 20,
    evaluation_score: 0.5,
    attention_check_present: true,
    attention_check_expected: 10,
    attention_check_response: 10,
    attention_check_passed: true,
    attention_check_index: 1,
    attention_check_total_for_phase: 3,
    response: {
      good: 1,
      beauty: 0,
      like: 0,
      pleasant: 1,
      dynamic: 2,
      stable: 3,
      unique: 4,
      showy: 5,
      bright: 7,
      cheerful: 6,
      warm: 5,
      fun: 4,
      loose: 8,
      relaxed: 7,
      calm: 6,
      soft: 5,
    },
  },
  {
    phase: "pre_sd",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "full",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_019",
    stimulus_label: "Stimulus 019",
    display_order: 19,
    evaluation_score: 1.5,
    attention_check_present: false,
    attention_check_total_for_phase: 3,
    response: {
      good: 2,
      beauty: 1,
      like: 1,
      pleasant: 2,
      dynamic: 3,
      stable: 4,
      unique: 5,
      showy: 6,
      bright: 8,
      cheerful: 7,
      warm: 6,
      fun: 3,
      loose: 7,
      relaxed: 6,
      calm: 5,
      soft: 4,
    },
  },
  {
    phase: "pre_matching",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "full",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_020",
    stimulus_label: "Stimulus 020",
    trial_index_within_artwork: 1,
    start_direction: "dark_start",
    initial_value: 40,
    matching_value: 122,
    adjustment_count: 11,
  },
  {
    phase: "writing",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "minimal",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_020",
    stimulus_label: "Stimulus 020",
    char_count: 180,
    essay: '明るい, "空"\r\n青い海\n次の行',
  },
  {
    phase: "post_matching",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "minimal",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_019",
    stimulus_label: "Stimulus 019",
    trial_index_within_artwork: 1,
    start_direction: "bright_start",
    initial_value: 200,
    matching_value: 135,
    adjustment_count: 9,
  },
  {
    phase: "post_sd",
    trial_type: "html-button-response",
    participant_id: "participant-001",
    subject_id: "participant-001",
    completion_code: "ABCD2345XY",
    condition_id: "objective_description_control",
    condition_label: "Objective description control",
    condition_index: 1,
    condition_source: "datapipe",
    prototype_stimulus_count: 20,
    sd_display_mode: "minimal",
    data_pipe_environment: "test",
    data_pipe_experiment_id: "exp-001",
    save_mode: "download",
    stimulus_id: "stimulus_020",
    stimulus_label: "Stimulus 020",
    display_order: 20,
    attention_check_present: true,
    attention_check_expected: 10,
    attention_check_response: 0,
    attention_check_passed: false,
    attention_check_index: 1,
    attention_check_total_for_phase: 2,
    response: {
      good: 1,
      beauty: 1,
      like: 1,
      pleasant: 2,
      dynamic: 4,
      stable: 5,
      unique: 6,
      showy: 7,
      bright: 6,
      cheerful: 5,
      warm: 5,
      fun: 4,
      loose: 6,
      relaxed: 5,
      calm: 4,
      soft: 3,
    },
  },
];

const state = {
  participantId: "participant-001",
  attemptId: "run_42",
  subjectId: "participant-001",
  completionCode: "ABCD2345XY",
  assignedConditionIndex: 1,
  assignedConditionSource: "datapipe",
  assignedCondition: {
    id: "objective_description_control",
    label: "Objective description control",
    writingTask: {
      stimulusRole: "target",
    },
  },
  targetStimulus: { id: "stimulus_020" },
  controlStimuli: [{ id: "stimulus_019" }],
  postSdStimuli: [{ id: "stimulus_020" }, { id: "stimulus_019" }],
};

const analysisRows = buildAnalysisRows(rows, state);
assert.equal(analysisRows.length, 6);
for (const record of analysisRows) {
  assert.equal(record.participant_id, state.participantId);
  assert.equal(record.attempt_id, state.attemptId);
  assert.equal(record.condition_id, state.assignedCondition.id);
  assert.equal(record.completion_code, state.completionCode);
  assert.equal(record.consent_gender, "female");
  assert.equal(record.consent_age, 25);
  assert.notEqual(record.phase, "consent");
  assert.ok(!("consent_signature" in record));
  assert.ok(!("consent_date" in record));
}
const [preSd, nextPreSd, preMatch, writing, postMatch, postSd] = analysisRows;
assert.equal(preSd.record_index, 1);
assert.equal(preSd.phase_order, 2);
assert.equal(preMatch.matching_trial_index_within_artwork, 1);
assert.equal(writing.essay, rows[4].essay);
assert.equal(preSd.phase, "pre_sd");
assert.equal(preSd.pre_sd_rank, 1);
assert.equal(preSd.sd_beauty, 0);
assert.equal(preSd.sd_pleasant, 1);
assert.equal(preSd.brightness_score, 5.5);
assert.equal(preSd.softness_score, 6.5);
assert.equal(preSd.attention_check_present, true);
assert.equal(preSd.attention_check_expected, 10);
assert.equal(preSd.attention_check_response, 10);
assert.equal(preSd.attention_check_passed, true);
assert.equal(preSd.attention_check_index, 1);
assert.equal(preSd.attention_check_total_for_phase, 3);
assert.equal(preSd.attention_check_phase_total, 3);
assert.equal(preSd.attention_check_phase_passed_count, 1);
assert.equal(preSd.attention_check_phase_failed_count, 2);
assert.equal(preSd.attention_check_phase_all_passed, false);
assert.equal(nextPreSd.attention_check_present, false);
assert.equal(nextPreSd.attention_check_phase_total, 3);
assert.equal(preMatch.matching_delta_from_initial, 82);
assert.equal(writing.writing_task_stimulus_role, "target");
assert.equal(postMatch.stimulus_analysis_role, "control");
assert.equal(postMatch.matching_delta_from_initial, -65);
assert.equal(postSd.is_post_sd_stimulus, true);
assert.equal(postSd.attention_check_present, true);
assert.equal(postSd.attention_check_passed, false);
assert.equal(postSd.attention_check_phase_total, 2);
assert.equal(postSd.attention_check_phase_passed_count, 0);
assert.equal(postSd.attention_check_phase_failed_count, 2);
assert.equal(postSd.attention_check_phase_all_passed, false);
assert.equal(preSd.prototype_stimulus_count, 20);
assert.equal(preSd.trial_type, "html-button-response");

const { consent, responses } = buildSubmissionFiles(rows, state);
assert.equal(consent.filename, "consent_participant-001_run_42.csv");
assert.equal(responses.filename, "responses_participant-001_run_42.csv");
assert.equal(consent.csvData, [
  "participant_id,attempt_id,trial_type,consent_date,consent_signature,consent_agreed_count,consent_complete",
  'participant-001,run_42,html-button-response,2026-05-28,"試験, ""名前""",4,true',
].join("\n"));

const [header, firstDataRow] = responses.csvData.split("\n");
assert.equal(header, ANALYSIS_CSV_COLUMNS.join(","));
assert.deepEqual(ANALYSIS_CSV_COLUMNS.filter((key) => key.startsWith("consent_")), [
  "consent_gender", "consent_age",
]);
assert.ok(ANALYSIS_CSV_COLUMNS.includes("trial_type"));
assert.ok(ANALYSIS_CSV_COLUMNS.includes("attention_check_passed"));
assert.ok(ANALYSIS_CSV_COLUMNS.includes("attention_check_phase_all_passed"));
assert.ok(firstDataRow.includes("participant-001,run_42"));
assert.ok(firstDataRow.includes("html-button-response"));
assert.ok(firstDataRow.includes("ABCD2345XY"));
assert.ok(firstDataRow.includes("female,25"));
assert.ok(responses.csvData.includes("stimulus_020"));
assert.ok(responses.csvData.includes('"明るい, ""空""\r\n青い海\n次の行"'));
assert.ok(!responses.csvData.includes("名前"));
assert.ok(!responses.csvData.includes("2026-05-28"));

// 改行を含まない例で本番と同数の行を確認。画面表示用の行は除外する。
const fullRows = [
  { phase: "intro" },
  rows[0],
  ...Array(20).fill(rows[1]),
  ...Array(20).fill(rows[3]),
  { ...rows[4], essay: "一行の回答" },
  ...Array(20).fill(rows[5]),
  ...Array(10).fill(rows[6]),
  { phase: "finish" },
];
const fullFiles = buildSubmissionFiles(fullRows, state);
assert.equal(fullFiles.consent.csvData, consent.csvData);
assert.equal(fullFiles.responses.csvData.split("\n").length, 72);
assert.ok(fullFiles.responses.csvData.endsWith(",female,25"));

for (const key of ["participantId", "attemptId"]) {
  for (const invalid of [undefined, "", "../foo", "a,b", 1]) {
    assert.throws(() => buildSubmissionFiles(rows, { ...state, [key]: invalid }), /ID/);
  }
}
assert.throws(() => buildSubmissionFiles([...rows, { participant_id: "other" }], state), /混在/);
assert.throws(() => buildSubmissionFiles([...rows, { attempt_id: "other" }], state), /混在/);
assert.throws(() => buildSubmissionFiles(rows.slice(1), state), /同意/);
assert.throws(() => buildSubmissionFiles([rows[0], ...rows], state), /同意/);
for (const invalid of [
  { consent_signature: "  " },
  { consent_complete: false },
  { consent_date: "" },
  { consent_agreed_count: 0 },
  { consent_agreed_count: 1.5 },
]) {
  assert.throws(() => buildSubmissionFiles([{ ...rows[0], ...invalid }, ...rows.slice(1)], state), /同意/);
}

console.log("analysis-export smoke passed");
