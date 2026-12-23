// 配布用の照合表と CSV に共通の群番号です。募集期間中は順序を変更しないこと。
const CONDITION_ORDER = [
  "counter_attitudinal",
  "objective_description_control",
  "irrelevant_control",
];

// 各条件の表示名、ライティング課題文、どの刺激に書かせるかをまとめます。
const EXPERIMENT_CONDITIONS = {
  counter_attitudinal: {
    id: "counter_attitudinal",
    label: "反態度的記述群",
    writingTask: {
      stimulusRole: "target",
      instructions: [
        "「この作品の魅力や、他者に推薦できる優れた点」についての推薦文を作成していただきます。",
        "この作品をまだ見たことのない他者に推薦する文章を書いてください。",
        "この作品の魅力や、素晴らしい点、他者に勧めることのできる価値のある点を、少なくとも3つ挙げてください。それぞれについて、なぜそう言えるのかが伝わるように、具体的に説明してください。あなた自身の言葉で書いてください。",
      ],
    },
  },
  objective_description_control: {
    id: "objective_description_control",
    label: "客観的描写統制群",
    writingTask: {
      stimulusRole: "target",
      instructions: [
        "この作品について、 あなたの個人的な感想や「良い・悪い」といった評価は含めず、「作品の構成要素」を客観的に記述してください。",
        "形、色彩の配置、線や面の構成、筆致や質感など、観察できる特徴を少なくとも3つ挙げて、具体的に説明してください。",
      ],
    },
  },
  irrelevant_control: {
    id: "irrelevant_control",
    label: "無関係統制群",
    writingTask: {
      stimulusRole: "non_target",
      instructions: [
        "この作品について、 あなたの個人的な感想や「良い・悪い」といった評価は含めず、「作品の構成要素」を客観的に記述してください。",
        "形、色彩の配置、線や面の構成、筆致や質感など、観察できる特徴を少なくとも3つ挙げて、具体的に説明してください。",
      ],
    },
  },
};

const CONDITION_IDS = [...CONDITION_ORDER];
const DEFAULT_CONDITION_ID = CONDITION_IDS[0];

function getConditionById(conditionId) {
  // 不明な条件 ID が来た場合は、安全側としてデフォルト条件に戻します。
  if (conditionId && EXPERIMENT_CONDITIONS[conditionId]) {
    return EXPERIMENT_CONDITIONS[conditionId];
  }

  return EXPERIMENT_CONDITIONS[DEFAULT_CONDITION_ID];
}

export {
  CONDITION_IDS,
  CONDITION_ORDER,
  DEFAULT_CONDITION_ID,
  EXPERIMENT_CONDITIONS,
  getConditionById,
};
