// CAA_BM_wave4 の募集開始時にだけ saveData を有効にする。
// パスワード、認証トークン、Drive の共有 URL は記入しない。
globalThis.EXPERIMENT_RUNTIME = {
  allowTestMode: false,
  dataPipe: {
    environmentName: "live-check",
    checkManifest: {"version":1,"test":true,"entries":{"067042783f30037238787c45781f3e6b0f782c0f79331040dfc9b6d8baba5ede":0,"4c484c9954010e46ce6b51c5f309997fd96cb9a636a4c4831b7e684e8f70be10":1,"f766abc9b04c36cd0bd963af5856cf163004a9186d87725a9e065a12852e63c8":2}},
    useConditionAssignment: false,
    saveData: true,
    experimentId: "qz6PSuZWQODO",
    timeoutMs: 20000,
  },
};
