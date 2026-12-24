// CAA_BM_wave4 の募集開始時にだけ saveData を有効にする。
// パスワード、認証トークン、Drive の共有 URL は記入しない。
globalThis.EXPERIMENT_RUNTIME = {
  allowTestMode: false,
  dataPipe: {
    environmentName: "live-check",
    checkManifest: {"version":1,"test":true,"entries":{"156269a86c4181c734b0a8cc9000b5fb26d483dfe043850b0fefaff35b9f99b1":0,"3422bfb27a7ffe0f9840e0f5c79f5927b695e8e1abed95521ed6aa5297919c36":2,"839403dd6b3d17f3ea8ff3ae2f4bd8b4e3af90b55086db4a239b82928d306347":1}},
    useConditionAssignment: false,
    saveData: true,
    experimentId: "qz6PSuZWQODO",
    timeoutMs: 20000,
  },
};
