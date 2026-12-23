// CAA_BM_wave4 の募集開始時にだけ saveData を有効にする。
// パスワード、認証トークン、Drive の共有 URL は記入しない。
globalThis.EXPERIMENT_RUNTIME = {
  allowTestMode: false,
  dataPipe: {
    environmentName: "production",
    useConditionAssignment: false,
    saveData: false,
    experimentId: "qz6PSuZWQODO",
    timeoutMs: 20000,
  },
};
