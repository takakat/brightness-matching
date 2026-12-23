# 動作確認と接続試験

## インターネットに送信しないテスト

Node.js 22 と Python 3 を使います。依存パッケージは `npm.cmd ci` で準備します。実験フォルダで次を実行します。

~~~powershell
npm.cmd run test:smoke
python -X utf8 tests/check-receipts-test.py -v
npm.cmd test
npm.cmd run build
$env:SERVE_DIST = '1'
npm.cmd test
Remove-Item Env:SERVE_DIST
~~~

ブラウザテストはローカルサーバー上で使い捨ての招待情報と接続設定を使い、外部リクエストを遮断します。jsPsychの配信には固定版のローカルコピー、DataPipeには模擬応答を使います。実際の研究担当者のGoogle Driveへの保存は別の試験です。

| 試験 | 確認点 |
|---|---|
| 無効URL・設定なし | 実験中止、送信なし |
| 3群の完走と再読込 | 群・ID・刺激順が固定され、署名と回答が別のCSVになる |
| テスト指定のない参加用URL | 入力前は未同意で、通常の操作で全課題を完了できる |
| 201・202 | 完了コードが回答と一致。自動保存は回答のみ |
| 片方・両方の送信拒否 | 問い合わせ番号。同意用の保存は同意の送信拒否時にだけ可能 |
| 通信断・タイムアウト | 終了表示へ進み、再送しない。氏名入りの自動保存なし |
| 照合 | 未着、重複、異なる実施ID、補充前のID、CSV不備を保留 |

## 研究担当者のGoogle Driveへの接続試験

2026年12月23日に3群各1人分の試験を実施し、6件ともDriveから取得したCSVが送信前のファイルとバイト単位で一致しました。試験後はDataPipeの受付を停止しました。以下は再検証時の手順です。

**ここから先は新しいDataPipeの実験と、研究担当者のGoogle Driveの保存先を確認してから実施します。** 実験設定と公開手順は [README](README.md) を参照してください。

1. テスト用の3群各1人分はブラウザテストで生成済みです。次のコマンドは送信しません。

~~~powershell
$private = Join-Path $HOME 'CAA_paper\private\CAA_BM_wave4'
$fixtures = Join-Path $private 'drive-fixtures'
python -X utf8 scripts/check-receipts.py $fixtures
node scripts/test-drive.mjs $fixtures
~~~

2. 新しく生成する場合だけ、空の別フォルダへのパスを `$env:TEST_CAPTURE_DIR` に設定して `npm.cmd test` を実行し、直後に `Remove-Item Env:TEST_CAPTURE_DIR` を実行します。既存のファイルは上書きしません。
3. 新しい実験の受付を一時的にオンにします。サイトは `saveData: false` のまま、新しい実験IDだけを設定し、下記のIDを同じ値に置き換えます。実行すると、架空データがDataPipeに送信されます。テストファイル内の `LOCAL_TEST_ONLY` はローカル試験由来であることを示す値です。

~~~powershell
node scripts/test-drive.mjs $fixtures --send-to '新しい実験ID'
~~~

4. `drive-test.jsonl` に送信結果が残り、同じフォルダからの二重送信を防ぎます。途中で止まった場合や転送待ちがあれば、再送せずDataPipe管理画面とDriveを確認します。試験終了後は募集開始までDataPipeの受付をオフにします。
5. 受信した6ファイルを改名・変換せず、別の空のフォルダ `drive-received` に取得し、次を実行します。テスト3人、各群1人、6ファイルで参考CSVとの一致を確認します。受付結果だけではDriveへの到着を確認できません。

~~~powershell
python -X utf8 scripts/check-receipts.py (Join-Path $private 'drive-received') --fixtures $fixtures
~~~

試験データの参加者IDは `test_`、配布分は `bm_` で始まります。試験分は実験完了数に含めません。

## 配布用URLの全件検査

実験プログラムを変更した場合や離脱補充の後は、公開する前に以下を実行します。招待台帳の有効な行を読み取り、URLをブラウザでそのまま使用します。外部の読み込みは遮断し、公開用ビルド、ローカルにあるjsPsychの固定版、DataPipeの模擬応答を使います。実際のGitHub PagesとDriveへの配信状況は別に点検します。

~~~powershell
$private = Join-Path $HOME 'CAA_paper\private\CAA_BM_wave4'
node scripts/invitations.mjs verify --private-dir $private
npm.cmd run build
node scripts/check-invitation-links.mjs --private-dir $private
~~~

- 各群の先頭の有効なURLでは、マウスとキーボードの操作で同意から終了まで進みます。残り57件でもブラウザ上のフォームに自動入力し、実験を最後まで実行します。テスト用クエリやテスト用の割付表は使いません。
- 受付の有効化とダミー送信先への切り替えはテストプロセスのメモリ上で行います。保存設定、配布表、本番の完了数は変更しません。
- 結果は台帳と同じ非公開フォルダの `link-check/index.html`、`link-check/results.json`、画面写真は `link-check/screens` に出力します。再実行時はこれらの検査結果を更新します。
- `--visual-only` で代表3件だけを `link-check-visual` に出力できます。`--public-state` は別に確認した公開状況を記録するためのオプションです。未確認の場合は省略します。
