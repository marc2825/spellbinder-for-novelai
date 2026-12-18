# Chrome Web Store での公開手順

Spellbinder for NovelAI を Chrome Web Store（以下「ストア」）で公開するまでの手順と、ストアの管理画面に入力する内容の下書きです（2026-12-18 時点の調査に基づく）。ストアの規約・画面は変わるため、入力の前に公式の文書で確認してください。

- 公開前にコードと文書で直す点: issue #68（manifest の最低バージョン、プライバシー、移行手順、ストア素材）、#67（既定のサイドパネル幅）
- **NovelAI の利用規約がすべてに優先します。** 名前に「NovelAI」を使うこと・配布することについて、NovelAI サポートの回答を得てから公開することを推奨します（[release-checklist](release-checklist.md#novelaiへの確認事項推奨)）

## 0. 公開前の判断（メンテナー）

| 判断 | 内容 |
|---|---|
| NovelAI への問い合わせ | 読み取り専用の非公式拡張機能の配布と、名前に「NovelAI」を使うことの可否。回答があるまでは公開しない、または「限定公開」にとどめる |
| 公開範囲 | 最初は **限定公開（Unlisted、リンクを知っている人だけ）** を推奨。ストア版の動作・更新・移行を確かめてから「公開」に切り替える |
| 開発者の区分 | **トレーダー（事業者）かどうか**の申告が必要。トレーダーの場合、氏名・電話番号・住所がストアに公開される。個人の趣味の配布なら「非トレーダー」が一般的だが、自分の状況で判断する |
| 連絡用のメールアドレス | アカウント作成後は変更できない。ストアの利用者に見える可能性があるため、専用のアドレスを用意する |

## 1. 開発者アカウントの登録

1. 公開用の Google アカウント（2段階認証を有効にする）で [Chrome Web Store デベロッパー ダッシュボード](https://chrome.google.com/webstore/devconsole) を開く
2. デベロッパー規約に同意し、登録料（一度だけ。執筆時点では US$5）を支払う
3. 連絡用メールアドレスを登録・確認する
4. トレーダー／非トレーダーを申告する

## 2. 公開するファイルの用意

1. issue #68 の修正を main に入れ、版を上げる（`CHANGELOG.md`・`package.json`・`src/version.ts`）
2. いつもどおりタグを push して GitHub Release を作る（[development.md](development.md#リリース)）。Release の `spellbinder-for-novelai-<版>-chrome.zip` が、そのままストアに上げるZIPになる（直下に `manifest.json`、ソースマップ・テストなし）
3. ZIP の `.sha256` を照合してから使う

ストアの API で自動アップロードする仕組みは入れていません（認証情報を CI に置かない方針）。毎回ダッシュボードから手動で上げます。

## 3. ストアに登録する

ダッシュボードで「新しいアイテム」→ ZIP をアップロードし、各タブを入力します。

### ストアの掲載情報

| 項目 | 下書き |
|---|---|
| 名前 | manifest の `name` が使われる: `Spellbinder for NovelAI (unofficial)` |
| 概要（132文字以内） | manifest の `description`。日本語の掲載文は下の「説明」で補う |
| カテゴリ | 「仕事効率化 › ツール」または「アートとデザイン」から選ぶ |
| 言語 | 日本語（画面が日本語のため）。英語の掲載文も追加できる |
| アイコン | 128×128 PNG（96px の絵＋16px の透明な余白を推奨。issue #68） |
| スクリーンショット | 1280×800（または 640×400）を1〜5枚。広いタブの画面で撮る（デモデータ） |
| 小さいプロモーション タイル | 440×280 |
| ホームページ | `https://github.com/marc2825/spellbinder-for-novelai` |
| サポート | `https://github.com/marc2825/spellbinder-for-novelai/issues` |

説明（日本語の下書き）:

```text
NovelAI の画像生成プロンプト（呪文）を、部品として保存・組み合わせ・比較するための非公式ツールです。サイドパネルで動き、データはこのブラウザの中だけに保存されます。

・ライブラリ: タグやフレーズに日本語の名前を付けて保存・検索
・ワークスペース: 部品をグループにまとめて ON/OFF し、Positive / Negative を組み立て
・プリセット、タグの重み調整、シャッフル、A/B比較、Experiment Lab
・タグ辞書: 日本語の別名で入力補完、日本語の語句をまとめてタグに置き換え（登録した語だけ。翻訳サービスは使いません）
・完全バックアップ（画像込み、パスワード暗号化も可）

非公式ツールです。NovelAI（Anlatan Inc.）とは提携していません。画像の生成は行わず、NovelAI のページへの書き込みもしません。プロンプトはコピーして NovelAI に貼り付けて使います。NovelAI の利用規約を守ってご利用ください（この拡張機能の説明より規約が優先されます）。

データを外部に送信しません（アクセス解析・同期・広告なし）。プライバシーポリシー: https://github.com/marc2825/spellbinder-for-novelai/blob/main/PRIVACY.md
```

### プライバシーへの取り組み（Privacy practices）

| 項目 | 下書き |
|---|---|
| 単一用途 | NovelAI の画像生成用プロンプトを、利用者が保存した部品から組み立て・比較・管理する |
| `sidePanel` の理由 | 拡張機能の画面をサイドパネルに表示し、ツールバーのボタンで開くため |
| ホストへのアクセス（content script: `https://novelai.net/image*`）の理由 | 利用者がサイドパネルで操作したときだけ、NovelAI の画像生成ページのプロンプト入力欄の文字列を読み取り、画面に表示・取り込むため。ページへの書き込み・生成の実行・NovelAI への通信は行わない |
| リモートコード | 使用しない（すべてのコードは ZIP に含まれる） |
| 収集・使用するデータ | **「ウェブサイトのコンテンツ」**に該当: 利用者の操作時に NovelAI のページのプロンプト欄を読み取る。読み取った内容はこの端末のブラウザ内だけに保存し、外部に送信しない。ほかの区分（個人を特定できる情報、認証情報、閲覧履歴、位置情報など）は該当しない |
| 開示・同意の証明 | 第三者への販売・譲渡をしない、単一用途と関係ない目的に使わない、信用力の判定に使わない、の3点にチェック |
| プライバシーポリシーの URL | `https://github.com/marc2825/spellbinder-for-novelai/blob/main/PRIVACY.md`（公開前に、対象へストア版を加える。issue #68） |

ストアの FAQ では、端末内だけで扱うデータでも扱いの開示とプライバシーポリシーが必要とされています。「データを収集しない」とだけ申告しないでください。

### 配布

| 項目 | 下書き |
|---|---|
| 公開範囲 | 最初は「限定公開」 |
| 地域 | すべての地域（NovelAI の提供地域に合わせる場合は絞る） |
| 料金 | 無料 |

### 審査担当者への説明（入力欄がある場合）

```text
NovelAI のアカウントがなくても、主要な機能は確認できます: 拡張機能のアイコンを押してサイドパネルを開き、「設定」→「デモを追加」でサンプルが入ります。ライブラリ・ワークスペース・出力のコピー・プリセット・シャッフル・比較・バックアップはこのデータで動作します。
NovelAI のページ（https://novelai.net/image）との連携は、プロンプト欄の読み取りだけです（ログインが必要）。書き込み・生成の実行はしません。
```

## 4. 審査に出す

1. すべてのタブを保存し、「審査のため送信」
2. 審査には数日かかることがある（ホストへのアクセスを含むため、時間がかかる場合がある）。不備の連絡が来たら、内容に合わせて修正して再提出する
3. 承認後、限定公開のリンクでインストールし、次を確かめる
   - ツールバーのボタンでサイドパネルが開く
   - データの保存・再起動後の保持
   - GitHub 版からの移行（GitHub 版で完全バックアップを保存 → ストア版で復元）
   - NovelAI のページでの読み取り（[REAL_SITE_CHECK.md](REAL_SITE_CHECK.md)）
4. 問題がなければ公開範囲を「公開」に切り替える

## 5. 公開した後

- README・install.md の「Chrome Web Store 版ではないため自動更新はありません」を、ストア版の案内に書き換える。GitHub Releases 版は開発版・手動更新として残すか決める
- 版を上げるたびに: GitHub Release を作る → 同じ ZIP をダッシュボードにアップロード → 審査に送信。ストア版は利用者の Chrome が自動で更新する
- GitHub 版とストア版は**別の拡張機能（別のID）**として扱われ、データは共有されない。両方を入れている利用者には、どちらか一方に完全バックアップで移ってもらう

## 参考（2026-12-18 時点）

- [Program Policies](https://developer.chrome.com/docs/webstore/program-policies/policies)
- [User Data FAQ](https://developer.chrome.com/docs/webstore/user_data)
- [Impersonation and Intellectual Property](https://developer.chrome.com/docs/webstore/program-policies/impersonation-and-intellectual-property)
- [Register your developer account](https://developer.chrome.com/docs/webstore/register)、[Trader FAQ](https://developer.chrome.com/docs/webstore/program-policies/trader-verification-faq)
- [Supplying Images](https://developer.chrome.com/docs/webstore/images)、[Complete your listing information](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)、[Privacy practices tab](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
- [Chrome Web Store review process](https://developer.chrome.com/docs/webstore/review-process)
