# 明るさマッチング実験　追加募集の運用

この版では、CrowdWorksで個別の参加用URLを配り、CAA群・ターゲット作品描写群・別作品描写群の各20人が実験を完了した時点で募集を終了します。割付はURLの発行時に決まり、DataPipeの順次割付は使いません。事前SD 20試行、事前マッチング20試行、記述1件、事後マッチング20試行、事後SD 10試行の順です。練習試行はありません。

**割付確認のための公開と募集開始は別の作業です。** 募集開始までは個別URLを配らないでください。過去の資料にあるOSFへの送信や手動の群指定は今回使いません。

## 1. 受け取り先を確認する

1. [DataPipe](https://pipe.jspsych.org/) で追加募集専用の実験を1件作成済みです。保存先は研究担当者本人のGoogle Driveの非公開フォルダです。既存の実験とOSFのデータは変更しません。
2. 新しいフォルダの所有者と共有範囲を確認します。署名と回答は同じフォルダに届くため、氏名を取り扱う人だけが閲覧できるようにします。署名と回答は共通のIDで対応付けられます。
3. 受付、順次割付、Base64、追加のメタデータ生成はオフにします。検証ではCSVを許可し、必須列を共通の `participant_id`、`attempt_id`、`trial_type` にします。60人分は120送信に相当し、さらに試験分・保留分もあるため、受付件数の上限は使いません。[検証設定](https://pipe.jspsych.org/docs/experiments/validation)
4. 新しい実験IDは [runtime-config.js](runtime-config.js) の `experimentId` に設定済みです。接続試験中は `saveData: false` を維持します。認証トークン、パスワード、共有リンク、台帳は公開ファイルに入れません。
5. 同意画面に、研究担当者個人のGoogle Driveでの一時受領、PCに残す控え、未着時の個別依頼の説明を加えています。募集前に、実際の運用・案内が研究計画と合致するか確認します。収集後は説明に沿って外部から遮断した研究用PCでパスワード管理し、一時ファイルの扱いも確認します。

## 2. 動作確認と本番公開

- [ローカル検証とDriveの接続試験](TEST_PRODUCTION.md) に従い、架空の3組を照合済みです。接続試験の6件は本番の集計から除きます。
- 割付の確認時は `saveData: false`、`useConditionAssignment: false`、`allowTestMode: false` で公開します。正しいURLでは「参加用URLを確認しました」と表示し、受付停止中は参加者の情報を取得せず、実験も開始しません。URLの欠落・誤りは別の案内で判別できます。
- `npm.cmd run build` で `dist/pages/` に検証用のファイルを作成します。GitHub Pagesは `main` のルートから公開するため、変更したソースと公開用照合表を反映してデプロイ後に入れ替わったことを確認します。台帳や検証結果は公開しません。
- 募集開始時は新しい実験でDataPipeの受付を有効にしてから、サイトの `saveData` だけを `true` に切り替えます。ブラウザに停止中の設定が残らないよう `index.html` の `runtime-config.js` の版番号を更新して再公開します。実験の設定と同意画面を確認してから配布します。受信障害時は配布を止め、進行中の参加者と保留分を確認します。

## 3. 配布と補充

非公開フォルダにある `invitations.csv` を使います。追加募集用の60件は作成済みです。台帳はGit管理の外に保管し、URLを含む列やバックアップを共有・公開しません。

~~~powershell
$private = Join-Path $HOME 'CAA_paper\private\CAA_BM_wave4'
node scripts/invitations.mjs verify --private-dir $private
~~~

- `counts` は有効な招待数、`completed` は実験完了数です。0がCAA群、1がターゲット作品描写群、2が別作品描写群です。配布順は無作為化済みです。上から順に未配布の有効な行を1人に1件割り当て、URLの `#invite=` 以降を含めて個別に伝えます。URLは転送しないよう案内します。
- 台帳の先頭7列は固定です。末尾の `delivery_status` に配布状況、`completion_status` に「完了」「照合待ち」「辞退」「離脱」など、`consent_received` と `responses_received` に着信状況、`notes` に必要最小限の記録を残します。CSVはUTF-8で保存します。確認済みの実験完了は「完了」と記入します。分析での除外は完了数から引きません。
- 同じURLを開き直しても群と参加者IDは固定されます。途中再開はできず、実施IDは毎回変わります。同じURLの再利用を静的ページだけで完全には防げないため、複数回の提出は保留して確認します。
- 辞退・離脱が確定したときだけ、台帳に記録して閉じ、次のコマンドで同じ群の別IDと別URLを発行します。未着・保留・分析除外は補充しません。

~~~powershell
node scripts/invitations.mjs replace --private-dir $private --participant-id '辞退または離脱した参加者ID'
node scripts/invitations.mjs verify --private-dir $private
npm.cmd run build
~~~

元の台帳がバックアップされ、旧行は `withdrawn` になります。**更新後の config/invitations.json を再公開し、反映を確認してから**末尾に追加されたURLを配ります。旧ページのキャッシュや開いたままの画面から遅れて届いたデータは照合時に保留します。

## 4. 納品と照合

通常の納品は完了コードのみです。[募集文と連絡文の案](CROWDWORKS.md) を参照してください。

- 回答用 `responses_参加者ID_実施ID.csv` は71行で、年齢・性別・群・完了コードを含みます。署名の列はありません。同意用 `consent_参加者ID_実施ID.csv` は1行で、氏名が入ります。
- 2件とも201または202であれば完了コードを表示します。202は転送待ちです。[DataPipeの保留状況](https://pipe.jspsych.org/docs/data/failures) を確認し、自動再送はしません。
- 片方でも受理を確認できない場合は実施IDの先頭13文字が問い合わせ番号です。氏名を聞かず、ID・実施ID・種類で照合します。通信断では同意記録の控えを保存できない場合があります。未着が確定したファイルだけを本人に依頼します。後から同一記録が届いても二重に数えません。
- 受信CSVは内容を加工せず、下記のコマンドで確認します。表計算ソフトで自由記述を開く場合は文字列として読み込みます。架空データは本番と分けてください。

~~~powershell
python scripts/check-receipts.py (Join-Path $private 'received') --registry (Join-Path $private 'invitations.csv')
~~~

受信先フォルダ直下を読み、台帳の有効ID、同意と回答の組、群、行数、完了コードの重複などを確認します。配布前の有効な行も両方未着として出るため、台帳の配布状況と見比べます。表示された完了コードと本人の報告を照合した上で台帳を更新します。自動で検収や台帳の書き換えは行いません。
