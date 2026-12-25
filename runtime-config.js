// CAA_BM_wave4 の募集開始時にだけ saveData を有効にする。
// パスワード、認証トークン、Drive の共有 URL は記入しない。
globalThis.EXPERIMENT_RUNTIME = {
  allowTestMode: false,
  dataPipe: {
    environmentName: "live-check",
    checkManifest: {"version":1,"test":true,"entries":{"095f08b7396a9033c71b2467b32c0906620ecab53a1e93b17bac3ba17d6b423c":0,"0d0fca1c39da48af125612b2720fbdc6da717a801af7a1315a7b0872a166e9fc":2,"67284a7f7a73ba5a80ee60335714342b59aa11cad8dc89fa9572a6e3723bd6f6":1}},
    useConditionAssignment: false,
    saveData: true,
    experimentId: "qz6PSuZWQODO",
    timeoutMs: 20000,
  },
};
