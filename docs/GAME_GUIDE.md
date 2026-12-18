# kan-game.app のゲームの作り方

kan-game.app で動くゲームに共通の構成と、実装の注意をまとめる。新しいゲームを足すときと、既存のゲームの間で実装をそろえるときに読む。

- ID 基盤そのものの仕様（API、Cookie、鍵、退会の流れ）は [`ID_DESIGN.md`](ID_DESIGN.md) を正とする。この文書は、ゲームの側から見た使い方だけを書く
- 各ゲームのルールと契約は、それぞれの repo の `docs/DESIGN.md` と `docs/DATA_CONTRACT.md` を正とする
- ここに書いた内容は 2026-11-16 に TAKO-SEN、NYORO-RIN、Vege-Table のコードを比べてまとめ、2026-11-22 に TAKO-SEN と NYORO-RIN のテストと entrypoint の構成を見直した。ゲームの側で作りを変えたら、この文書も直す

## ゲームの一覧

| ゲーム | repo | 本番 | dev | 構成 | kan/game の binding |
|---|---|---|---|---|---|
| TAKO-SEN | `kan/tako-sen` | `tako.kan-game.app`（Worker `tako`） | `tako-dev.kan-game.app` | 1 パッケージ | `GAME_TAKO` |
| Vege-Table | `kan/vegtab` | `vegtab.kan-game.app`（Worker `vegtab-api-production`） | `vegtab-dev.kan-game.app` | 1 パッケージ | `GAME_VEGTAB` |
| NYORO-RIN | `kan/nyoro-rin` | `nyoro.kan-game.app`（Worker `nyoro`） | `nyoro-dev.kan-game.app` | 1 パッケージ | `GAME_NYORO` |
| calc ball | `kan/calc-ball` | 未定（公開前） | `calc-dev.kan-game.app`（Worker `calc-dev`） | 1 パッケージ | `GAME_CALC`（dev だけ） |

Pu-Jan（kan/pujan）は公開せずに終えた（kan/pujan#24、kan/pujan はアーカイブ）。

kan-game.app のゲームの基本形は、TAKO-SEN と NYORO-RIN の構成（1 パッケージ）とする。**新しいゲームは NYORO-RIN を手本にする。** NYORO-RIN は TAKO-SEN を手本に後から作ったので、TAKO-SEN で後から分かった改良を初めから持ち、画面とルーティングの分け方も整理されている。TAKO-SEN にしか無い機能（デイリー、週間ランキング、通知、実績）は TAKO-SEN を見る。ゲームの間で共通にする部品（kan/game#3）も、この構成から使う形を基準にする。

Vege-Table は、独立したアプリとして作ってから合流した。workspace の構成と Hono をやめて基本形にそろえた（kan/vegtab#125）。Worker は素の `fetch` とルートの表で、Hono と zod は使わない。画面は Vue に Pinia と vue-i18n を加えて使う。URL を持つ画面があるので、vue-router の代わりに自前の router（`src/ui/lib/router.ts`）を持つ。

## 全体の構成

```text
ブラウザ ──(Cookie: __Secure-kg_id)──> <game>.kan-game.app（ゲームの Worker）
                                          │ binding ID ─────────> kan-game（ID 基盤の Worker）
                                          │   /api/id/* の中継、registerName などの RPC
                                          │ D1（ゲームの記録）
                                          │
kan-game（ID 基盤）── binding GAME_<名前> ─> ゲームの Worker の GameService
                         退会のときの deleteAccount(id)
```

- 1 つのゲームは 1 つの Worker で、画面（Workers Static Assets）と API（`/api/*`）を配る。`assets.run_worker_first: ["/api/*"]` で API だけを Worker に通し、ほかは SPA として配る
- ID 基盤とゲームは互いに Service Binding を持つ。HTTP の口を公開しないので、署名や共有の秘密は要らない
- ゲームは ID の Cookie を自分で検証する。検証のたびに ID 基盤へは問い合わせない
- ID と名前は ID 基盤が持ち、記録はゲームの D1 が持つ。ゲームの D1 は ID（UUID）をそのまま `account_id` に使う

### 守ること

- ID が無くても、通信できなくても遊べるようにする。問題の生成とプレイは端末で完結させ、サーバーは記録の検証、ランキング、デイリーの配布だけを受け持つ
- パズルの判定はコア（`src/core/`）に置き、画面と Worker から同じものを呼ぶ。Worker で判定を書き直さない。サーバーが記録を確かめるときは、コアでシードから盤面を作り直す
- 所有権の証明は ID の Cookie だけで行う。端末で作った匿名の ID や、本文に書かれた ID を信じない
- ほかの人の ID（`account_id`）を応答に出さない。自分の行は、サーバーで比べて `isSelf` だけを返す。ポータルの画面も ID を表示しない。プライバシーポリシー（`public/privacy.html`）は「ID は公開しない」と書いている

## リポジトリの構成（1 パッケージの場合）

```text
src/
  core/       盤面、ルール、Solver、Generator、難易度、成績、保存、送信キュー（pure TypeScript）
  ui/         入力、画面のコンポーネント、盤面生成の Web Worker、ID とオンラインの処理
  worker/     API、GameService
  App.vue
migrations/   D1 のマイグレーション
scripts/      dev.mjs、ライセンス一覧の生成、集計 CLI など
tests/        テスト
docs/         DESIGN.md、DATA_CONTRACT.md、DEPLOY.md
AGENTS.md     エージェント向けの規則（仕様は書かず、docs/ を正とする）
```

- Worker の entrypoint は、default export（HTTP と定期実行）と、名前付き export の `GameService`（`WorkerEntrypoint` を継承したクラス）の 2 つを持つ。TAKO-SEN と NYORO-RIN は `src/worker/main.ts` で 2 つだけを export し、HTTP と定期実行の本体の `index.ts` と分けている。`index.ts` は cron の式（TAKO-SEN の `CRONS`、NYORO-RIN の `SWEEP_CRON` など）も export していて、テストと他のモジュールがそれを import する。workerd は entrypoint のモジュールの名前付き export をすべて entrypoint の候補として扱うので、entrypoint ではない export を持つモジュールを `wrangler.jsonc` の `main` にしない。テストを `@cloudflare/vitest-plugin` に移した後も、両ゲームはこの理由で分けたままにしている（2026-11-22 に確認）
  - 分けるかどうかの基準: `index.ts` が entrypoint 以外を export するなら分ける。default export しか持たないなら、`index.ts` に `GameService` を置いて `main` にしてもよい
- `App.vue` に画面を詰め込まない。NYORO-RIN は画面を `MenuDialog.vue` などに、処理を composable（`use-play.ts`、`use-online.ts` など）に分けている。TAKO-SEN の `App.vue` は 3000 行を超えている
- 文書は、ゲームのルールと設計の正本（`DESIGN.md`）、ID、保存データ、API、D1 の契約（`DATA_CONTRACT.md`）、デプロイの手順（`DEPLOY.md`）に分ける。AGENTS.md には仕様を写さず、規則と開発の知見だけを書く

## ID 基盤との接続

### 依存として入れる（パッケージ `kan-game`）

ID の契約は、kan/game がパッケージ `kan-game` として配る。ゲームは tag を指して依存に書く（kan/game#3 で 2026-11-21 に決めた）。

```sh
npm install "kan-game@github:kan/game#semver:^1.0.0"
```

| import する名前 | kan/game のファイル | 用途 |
|---|---|---|
| `kan-game/token` | `src/token.ts` | Cookie の検証 |
| `kan-game/rpc` | `src/rpc.ts` | `ID` binding の型と `GameService` の契約 |
| `kan-game/name-rules` | `src/name-rules.ts` | 名前の規則（「名前」の節） |
| `kan-game/games` | `src/games.ts` | ゲームの一覧と、姉妹作とポータルの URL（「姉妹作への導線」の節） |
| `kan-game/testing/fake-id-platform` | `testing/fake-id-platform.ts` | テスト用の `IdRpc` の偽物 |
| `kan-game/testing/test-id-cookie` | `testing/test-id-cookie.ts` | テスト用の鍵と Cookie |
| `kan-game/test-vectors/id-token.json` | `test-vectors/id-token.json` | `token.ts` の検証の結果を固定するテストベクター |

- TypeScript のソースのまま配る。Vite、vue-tsc、Vitest、wrangler（esbuild）は `node_modules` の `.ts` をそのまま読む。ゲームの tsconfig は `moduleResolution: "Bundler"` にし、`lib` を `ES2022` 以上にする（`name-rules.ts` が `Intl.Segmenter` を使う）。node は `node_modules` の `.ts` の型を除去しないので、`scripts/*.ts` から node で直接 import しない
- パッケージのコードは kan/game のテストが確かめるので、ゲームのテストでテストベクターによる検証を繰り返さなくてよい
- ゲームのライセンス一覧（`scripts/licenses-plugin.ts`）は、`kan-game` を第三者の OSS として数えない。kan/game には LICENSE のファイルが無く、そのままでは `UNKNOWN` として載る。`packageDirOf` で自前のコードとして扱う
- 版は semver で、メジャーを上げるのは互換が無くなるときだけ。kan/game が新しい版を出したら、ゲームは `npm install "kan-game@github:kan/game#semver:^<版>"` で上げる。git の tag の依存に Dependabot が更新の PR を出すかは、ゲームを切り替えたあとに出す最初の版で確かめる（kan/game#5）。出せなければ npm に公開するかを決め直す
- kan/game のマイグレーションをテストに使う場合（TAKO-SEN の `tests/kan-game/0001_initial.sql`）は、今のところ写して持つ。写し元のコミットを AGENTS.md に書く

TAKO-SEN、NYORO-RIN、vegtab は、2026-11-22 に写しからパッケージへ切り替え、写しを消した（kan/tako-sen#35、kan/nyoro-rin#17、kan/vegtab#129）。残る写しは、上のマイグレーションだけである。

### wrangler.jsonc

| 項目 | ローカル | dev | 本番 |
|---|---|---|---|
| `services` の `ID` | `kan-game-local` | `kan-game-dev` | `kan-game` |
| `ID_COOKIE_NAME` | `__Secure-kgdev_id` | `__Secure-kgdev_id` | `__Secure-kg_id` |
| `ID_ISSUER` | `localhost` | `dev.kan-game.app` | `kan-game.app` |
| `ID_PUBLIC_KEYS` | `[]`（`scripts/dev.mjs` が kan/game の `.dev.vars` から渡す） | dev の公開鍵 | 本番の公開鍵 |
| `ALLOWED_ORIGINS` | `scripts/dev.mjs` が渡す | `https://<game>-dev.kan-game.app` | `https://<game>.kan-game.app` |

- `ID` binding は entrypoint を指定せずにつなぐ（ID 基盤の default export が `WorkerEntrypoint`）
- 署名鍵を入れ替えるときは、すべてのゲームの `ID_PUBLIC_KEYS` に新しい公開鍵を足してデプロイしてから、ID 基盤の鍵を替える（ID_DESIGN.md「鍵の管理」）。ゲームを足したら、その手順の対象にも入る
- `d1_databases`、`services`、`triggers`、`vars`、`secrets` は `env` へ継承されないので、環境ごとに書く
- `compatibility_date` は新しいもの（今は `2026-09-15`）にし、`observability` を有効にする

### Cookie の検証（`src/worker/auth.ts`）

- 公開鍵は isolate ごとに 1 回だけ import してキャッシュする。import に失敗したときはキャッシュしない
- `verifyIdCookie` で同名の Cookie をすべて検証する（1 つ目だけを見ない）
- 検証を通った ID でも、`deleted_accounts` にあるものは退会済みとして `410` で断る
- 結果は `ok` / `unauthorized` / `deleted` の 3 つで返し、API ごとに必要な結果を選ぶ

### `/api/id/*` の中継

画面は自分のオリジンの `/api/id/*` を呼び、Worker は `env.ID.fetch(request)` で元のリクエストをそのまま渡す。例外のときは `503` を返す。

- ヘッダーを組み立て直さない。ID 基盤は `CF-Connecting-IP` で頻度を数えるので、落とすと全ゲームの新規の利用者が 1 つの枠を共有し、すぐ `429` になる
- `Origin` も ID 基盤が確かめる。ゲームのオリジンを kan/game の `ALLOWED_ORIGINS` に足す

### 名前

- 名前は `POST /api/id/session` の応答で受け取る。`getName` は使わなくてよい
- 名前の登録は、ゲームの API が `registerName` の RPC を呼び、結果をゲームの D1（TAKO-SEN `leaderboard_profiles`、NYORO-RIN `profiles`）にも写す
- 結果（`ok` / `already_named` / `name_taken` / `invalid` / `no_id`）は `switch` で分け、`default` で `never` に代入して網羅を型で検査する。kan/game が結果を足したときに気付ける
- 画面とゲームの Worker で名前を前もって確かめるときは、`kan-game/name-rules` の `nameProblem`（`length` / `chars`）と `normalizeName` を使う。絵文字を描き分けるときは `nameParts` を使う。TAKO-SEN と NYORO-RIN は、手で写していた規則を `kan-game/name-rules` の import に置き換えた

### 退会（`GameService.deleteAccount`）

- `deleted_accounts` への INSERT と、`ACCOUNT_TABLES` に並べた表からの DELETE を、1 つの `batch` で行う。何度呼んでも同じ結果にする
- 退会の途中に書かれた行を消すため、定期実行で `sweepDeletedAccounts` を回す。デイリーの生成など、別の処理の定期実行に相乗りさせない（止めたときに掃除も止まる）
- **`account_id` を持つ表を足したら、`ACCOUNT_TABLES` にも足す。** 並べ忘れをテストで検出する（D1 の `sqlite_master` から `account_id` 列を持つ表を列挙して比べる。kan/tako-sen#29、kan/nyoro-rin#12）
- R2 や KV に ID ごとのものを置いた場合も、`deleteAccount` で消す（vegtab はリプレイとランキングのキャッシュ）
- 退会で消えるものと残るものは、プライバシーポリシーに書いてある。表を足したら、ポリシーの該当箇所と食い違わないかを確かめる

## Worker の API

### 応答と入力

- JSON の応答は 1 つの関数（`json()`）で作り、`Cache-Control: no-store` を付ける。ID ごとに違う応答を、途中のキャッシュに持たせないため
- エラーは `{ "error": "<code>" }` で返す。コードは `snake_case` の識別子にし、文を入れない
- 本文は上限つきで読む（`readLimitedBody`）。`Content-Type` の確認と JSON の解析は `readJsonBody` にまとめ、`415` と `400` を API ごとに書かない
- ルートは表で持つ（NYORO-RIN の `ACCOUNT_ROUTES`）。if の連鎖にすると、メソッドの許可や制限の付け忘れが見えにくい
- `Origin` の確認: POST は許可したオリジンを必須にする。`Origin` の無い GET は通す。`ALLOWED_ORIGINS` が空なら `503`
- 予期しない例外は `500` と `{ "error": "internal_error" }` にし、ログに出す。vegtab は `src/worker/main.ts` の `fetch` で例外を拾い、ログに `unhandled_error` を出す

### 回数の制限

ゲームの Worker は Workers Rate Limiting を使わず、D1 の表で ID ごとに数えている（ID 基盤は Rate Limiting の binding を使う）。

- **重い処理（盤面の作り直し、リプレイの検証）より前に数える。** NYORO-RIN の `/api/plays` の順が手本になる
  1. 保存済みの記録と同じなら、作り直さずに結果を返す（`compareStoredPlay`）
  2. 新しい記録だけ、枠を取る（`takeUploadSlot`、60 秒に 10 件）。取れなければ `429`
  3. 枠が取れたら検証して保存する
- 制限に使う表も `account_id` を持つので、`ACCOUNT_TABLES` に入れる

### 記録とランキング

- 端末の完了記録は、名前を決める前から送ってよい。ランキングに載せるのは、名前と公開への同意を設定した後のクリアだけにする
- 同意の版は定数にし、SQL に直接書かない（NYORO-RIN の `RANKING_CONSENT_VERSION`）
- 問題 ID の形式の確認は 1 つの関数にする（NYORO-RIN の `isPuzzleId()`）
- 記録の正しさは、シードから作り直した盤面と照合して確かめる。TAKO-SEN と NYORO-RIN は解の照合で、時間とヒントの回数は申告値として扱う。vegtab は操作列をコア（`src/core/`）で再生して確かめる
- ランキングは、応答に ID を入れず、Cookie があれば `isSelf` を付ける。Cookie が無くても読めるようにする

### デイリー

- 日付は日本時間の暦日（UTC+9 固定）で、0 時に切り替える
- 盤面はサーバーで作って D1 に置き、画面へは正解を含まないスナップショットを配る
- **seed を日付から計算できる形にしない。** repo を公開しているので、日付だけで作ると、先の日の盤面を誰でも前もって解ける。vegtab の `src/worker/lib/seed.ts`（kan/vegtab#116）のように、Worker の secret の HMAC（`HMAC-SHA256(secret, "<game>-daily:<日付>")`）から作る。TAKO-SEN は日付から作っていて、kan/tako-sen#23 で直す
- 前日のうちに作っておくのはよい。当日より先の日の盤面や seed は返さない
- 盤面の版は通常の問題と分け、凍結する。作り方を変えるときは版を上げ、切り替えの日より前の日は旧版のまま残す

## 画面

### PWA

- `vite-plugin-pwa` で manifest と Service Worker を作る。TAKO-SEN と NYORO-RIN の `vite.config.ts` が同じ設定を持つ
- **`@cloudflare/vite-plugin` でビルドするゲームでは、VitePWA などの Vite プラグインを `applyToEnvironment` で画面（`client`）に絞る。** 絞らないと Worker の環境でも動く。Vege-Table では `registerSW.js` が Worker のモジュールとして上がり（kan/vegtab#135、e047136）、NYORO-RIN の Worker の出力にも `manifest.webmanifest` が出ていた。ライセンス一覧のプラグイン（`scripts/licenses-plugin.ts`）は kan/nyoro-rin#22 からこの形になっている
  - `registerType: "autoUpdate"`、`injectRegister: false`、`skipWaiting`、`clientsClaim`
  - `navigateFallbackDenylist: [/^\/api\//]`
- API の応答は Service Worker でキャッシュしない
- 新しい版を出した直後に、古い画面が消えたチャンクを読みに行って失敗する。`main.ts` で `vite:preloadError` を受けて読み込み直す（`src/ui/stale-chunk.ts`、60 秒に 1 回まで）。router の `onError` だけでは、router を通らない動的 import と CSS の preload を拾えない
- Service Worker の登録は、最初の盤面の表示と競わないよう、load の後に行う（NYORO-RIN の `registerSW()`）

### ホーム画面に追加

`src/ui/install.ts` と `InstallSteps.vue`（TAKO-SEN と NYORO-RIN で同じ）を使う。

- `beforeinstallprompt` を受け取れるブラウザでは、ボタンからそのままインストールさせる
- iPhone と iPad の Safari には、共有メニューから追加する手順を出す。`isSafari()` は UA に `Safari/` を含むアプリ内ブラウザ（`CriOS`、`FxiOS`、`EdgiOS`、`OPiOS`、`GSA/`、`YJApp`、`Line/`、`Instagram`、`FBAN`、`FBAV`）を除く。どれも共有メニューの位置や項目が手順と違う
- ホーム画面から開いているとき（`display-mode: standalone`）はボタンを出さない

### 「このゲームについて」とライセンス一覧

- 載せるもの: kan-game.app のポータル、利用規約、プライバシーポリシーへのリンク、アプリの版、使っている OSS のライセンス
- 版は `vite.config.ts` で `package.json` の version と短縮した commit から作り、`__APP_VERSION__` で埋め込む（NYORO-RIN の `appVersion()`）。プレイログや感想に送る `app_version` と同じ値にする
- ライセンス一覧は `scripts/licenses-plugin.ts` が build のときに `licenses.json` を作る。今いちばん新しいのは TAKO-SEN のもの（kan/tako-sen@de78c18）
  - Vite と Rollup の `LICENSE.md` からは「Licenses of bundled dependencies」の節を外す（画面に入らない Node 側の依存のため）
  - 同じ `name@version` は 1 件にまとめる。ライセンスのファイルは名前の順にすべて読み、同じ本文は 1 回にする
- Service Worker に入る workbox のパッケージは手で並べるので、`scripts/check-sw-licenses.ts` で `dist/workbox-*.js` と突き合わせ、ずれたら build を失敗させる

### 姉妹作への導線

ゲームの画面から、ほかのゲームとポータルへ移れるようにする。一覧とアイコンは `kan-game/games` から取り、ゲームの側で写さない。3 つのゲームが実装している。置き場所の取り決めは、各 repo の `docs/DESIGN.md` にある。

| ゲーム    | 実装                                                                                                    | 取り決め                                |
| --------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| NYORO-RIN | kan/nyoro-rin@5fe1527 の `src/ui/OtherGamesBar.vue`、`src/ui/other-games.ts`、`src/styles.css` の `.other-games` | 「21.3 ほかのゲーム」                   |
| TAKO-SEN  | kan/tako-sen@7b734c3 の `src/ui/OtherGamesBar.vue`、`src/ui/other-games.ts`、`src/styles.css` の `.other-games` | 「19. クリアと統計」の末尾 |
| Vege-Table | kan/vegtab@ac720ce の `src/ui/components/OtherGamesBar.vue`、`src/ui/lib/otherGames.ts`               | 「2.1 ほかのゲームへの導線」            |

- 「ほかのゲーム」の行に、`otherGames(<自分の id>)` のアイコン（`iconUrl(game)`）とタイトルを並べ、`gameUrl(game, location.hostname)` へリンクする。説明はリンクの `title` に入れる。末尾に「すべてのゲーム」としてポータルへのリンクを置く
- `gameUrl` と `portalUrl` は、本番のホストで開いたページからは本番へ、dev と localhost からは dev へリンクする。手元の開発で横に起動した kan/game のポータルを指したいときは、ポータルの URL をゲームの側で作ってよい（NYORO-RIN は `src/ui/auth.ts` の `portalUrl`）
- リンクは同じタブで移る普通のリンクにする（`target` を付けない）
- 置き場所はプレイ画面の最下部、盤面の下の操作欄のさらに下に 1 行で置く。盤面の上のバーには置かない
  - 誤タップを防ぐため、操作欄とは罫線で分け、文字（caption の大きさ）とアイコン（20px）を小さく、色を薄くする
  - 1 行に保つため、この行では「ほかのゲーム」のラベルを出さない。ゲームが増えて幅に収まらないときは、折り返さず横にスクロールさせる
  - READY など、盤面を覆う画面を出している間は `inert` にする
- プレイ画面とは別に HOME（TOP）を持つゲームは、HOME にも行を出す。HOME の行は画面の高さによらず常に出し、ラベルを出して折り返してよい（Vege-Table はカレンダーの下）
- 画面の高さが足りない端末では、プレイ画面の行を CSS のメディアクエリで隠す
  - HOME を持たないゲーム（NYORO-RIN、TAKO-SEN）は、行をメニューへ移す。両方を描画しておき、メディアクエリで片方だけを出す。メニューの中ではラベルを出し、折り返してよい
  - HOME を持つゲーム（Vege-Table）は、プレイ画面の行だけを隠し、メニューへは移さない。HOME に常に出ているため
- 「足りない」の条件は画面の構成で変わるので、ゲームごとに幅ごとの高さを測って決める。盤面の大きさが画面の高さで変わるゲームは「行を足しても盤面が小さくならない高さ」を、幅だけで決まるゲームは「行を足しても画面がスクロールしない高さ」を測る

  | ゲーム     | 測ったもの                 | 行の高さ | 条件                                                                                                   |
  | ---------- | -------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
  | NYORO-RIN  | 盤面が小さくならない高さ   | 37px     | `(max-height: 599px), (min-width: 431px) and (max-height: 719px)`                                      |
  | TAKO-SEN   | 画面がスクロールしない高さ | 49px     | `(max-height: 652px), (min-width: 431px) and (max-height: 782px)`                                      |
  | Vege-Table | 盤面が小さくならない高さ   | 47px     | `(max-height: 615px), (min-width: 376px) and (max-height: 670px), (min-width: 431px) and (max-height: 719px)` |

  - NYORO-RIN で測った高さは、幅 320px で 465px、430px で 575px、最大の幅 560px で 705px
  - Vege-Table で測った高さは、幅 320px で 585px、375px で 616px、430px で 671px、最大の幅 480px で 720px
  - TAKO-SEN で測った高さは、幅 320px で 561px、430px で 653px、最大の幅 560px で 783px

- アイコンは data URL なので、ほかのオリジンを読まず、オフラインでも欠けない。今のゲームの CSP（「応答のヘッダー」の節）は `img-src` を持たないので、そのまま表示できる。CSP に `img-src` か `default-src` を足すときは `data:` を含める
- ゲームが足されたら、`kan-game` の版を上げると並びに出る。ゲームの側のコードは変えなくてよい

### ID とオンライン（`src/ui/auth.ts`）

- 起動時と `online` イベントで `POST /api/id/session` を呼ぶ
- 確認が取れていない間（`status` が `ready` でも `loading` でもない間）は、30 秒ごとに問い合わせ直す。保存済みの ID を持つ端末も対象にする（NYORO-RIN の `UNCONFIRMED_RETRY_MS`）。`401` が続くときは間隔を延ばす
- 引き継ぎと復旧はポータルのアカウント画面で行う。ゲームの画面に引き継ぎの入力を置く場合（TAKO-SEN）は、引き継ぎとセッションの応答が競合したとき、最後に送った方を正にする

### 端末の保存

- キーは `<game>.<名前>.v<版>` の形にし、ID ごとのものは `:<ID>` を後ろに付ける。設定は 1 つの JSON にまとめる（NYORO-RIN の `nyoro-rin.settings.v1`）
- 形式を変えるときは版を上げ、旧版からの移し方と、壊れたデータの扱いをテストする
- `localStorage` へのアクセスが例外を投げる環境があるので、読み書きは 1 か所の関数を通す（NYORO-RIN の `ui/browser-storage.ts`）
- 送れなかった記録のキューは、件数に上限を持たせ（NYORO-RIN の `Outbox<T>`、100 件）、ID ごとに分ける。別の ID の分を送らない。読めないキューは捨てずに退避する（TAKO-SEN の `.corrupt`）
- ゲームの状態を CSS class や表示色で表さない

### ブラウザの機能の失敗に備える

- 盤面を作る Web Worker の返答には期限を付け、過ぎたらメインスレッドで作る（TAKO-SEN の `REPLY_TIMEOUT_MS`）
- 振動は 1 つの関数から呼び、例外を拾う（TAKO-SEN の `requestVibration`）

### 応答のヘッダー（`public/_headers`）

```text
/*
  Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

https://<game>-dev.kan-game.app/*
  X-Robots-Tag: noindex
```

dev は検索エンジンに載せない。NYORO-RIN と vegtab がこの形で、TAKO-SEN は足りない（kan/tako-sen#26）。

## ローカルの開発

`scripts/dev.mjs` が、ID 基盤（kan/game の `cf dev`）と、ゲーム（`vite`）の 2 つをまとめて起動する。ゲームの画面と Worker は `@cloudflare/vite-plugin` でまとめてビルドするので、Worker は vite の中で動き、`/api` の proxy は要らない。Worker のソースを変えると HMR で反映される。dev.mjs は TAKO-SEN で作り、ほかのゲームが写した。

- 2026-12-05 の時点では、どのゲームも Vite の形へ移る途中にある（kan/tako-sen#40、kan/vegtab#135、kan/nyoro-rin#22、試した記録は kan/pujan#23）。この節は移った後の形を書く。移る前のゲームは、ID 基盤、ゲームの API（`wrangler dev`）、画面（`vite`）の 3 つを起動し、Vite の proxy で `/api` を API へ送る。API の `wrangler dev` は `dist` が無いと起動しないので、初回は `npm run build` を済ませる。kan/game は Vite を入れず、cf の Wrangler bundler の経路（cf が dev と build を wrangler に任せる）で動かす（#16、#23）
- kan/game はゲームの隣（`../game`）に置く。別の場所なら `KAN_GAME_DIR` で指定する。kan/game 側で `npm install`、`npm run generate-key -- --dev-vars`、`npm run db:migrate:local` を済ませておく
- **kan/game は `cf dev` で起動する。** kan/game には `wrangler.jsonc` が無いので、`wrangler dev` では起動できない（#23 で `cloudflare.config.ts` へ移した）
  - dev.mjs は、kan/game の中で `npx cf dev --mode local -- <wrangler dev の引数>` を実行する（`cwd` を kan/game にする）。`--port`、`--inspector-port`、`--var` は `--` の後ろに書けば wrangler dev へそのまま渡る。`--mode local` は、下の `CLOUDFLARE_ENV` を消し忘れたときにも kan/game をローカル用の設定で起動させる
  - ローカルの D1 は `.cloudflare/state/` に置かれる。wrangler の頃の `.wrangler/state/` は読まれないので、`npm run db:migrate:local` を当て直す
  - 2026-12-10 に、cf 1.0.0 と wrangler 4.169.0 の `cf dev` に、vite-plugin 1.72.1 の Worker から `ID` binding で届くことを確かめた（#23）
- ゲームの Worker は dev registry で、別プロセスの ID 基盤（`kan-game-local`）に `ID` binding でつながる。ローカルでも本番と同じ経路で ID を発行し、ログインを省く仕組みは作らない
- **dev registry の場所は wrangler の場所にそろえる。** `scripts/dev.mjs` が環境変数 `CLOUDFLARE_DEV_REGISTRY_PATH` を `~/.config/.wrangler/registry` に設定する。この値を、kan/game の `cf dev` とゲームの `vite` の両方へ渡す
  - `cf dev` は内部で `wrangler dev` を動かすので、登録先は wrangler と同じ（既定は Linux で `~/.config/.wrangler/registry`）で、この環境変数が既定より優先される（#23 で確かめた）
  - Linux での既定の場所は、`wrangler dev` が `~/.config/.wrangler/registry`、`@cloudflare/vite-plugin` が `~/.config/cloudflare/dev-registry/v5` で違う。そのままでは、ゲームの `ID` が `Worker "kan-game-local" not found` で 503 になる
  - `~/.config/.wrangler/registry` は Linux での wrangler の既定の場所で、macOS と Windows では wrangler の既定の場所が違う。dev.mjs が 2 つのプロセスへ同じ値を渡すので、どの OS でも 2 つの場所はそろう（kan/nyoro-rin#22 の指摘）
  - どちらもこの環境変数を既定より優先する。kan/pujan#23 で、wrangler 4.156.0 と 4.171.0、vite-plugin 1.72.1 と 2.0.0-rc.9 の組み合わせで確かめた
  - wrangler の場所に合わせるのは、Linux では、kan/game を単独で `npm run dev` したときや、Vite へ移る前のゲームの `wrangler dev` と同じ場所になるため。移る前のゲームの dev.mjs が同じ値を渡しても動きは変わらない
  - Vite へ移る PR で、dev.mjs にこの設定を足す
- **ゲームの dev.mjs は、シェルの `CLOUDFLARE_ENV` を子のプロセスへ渡さない。** kan/game の `cf dev` とゲームの `vite` の、どちらの環境からも消す（kan/vegtab#135、fdc7458）
  - 手でデプロイしたときの値がシェルに残っていると、kan/game の `cf dev` もその値を mode として読む。cf の文書には「`CLOUDFLARE_ENV` では mode を選ばない」とあるが、cf 1.0.0 の `cf dev` は `CLOUDFLARE_ENV=dev` で dev の設定（`kan-game-dev`）で起動した（#23）。kan/game が `kan-game-local` 以外で起動すると、`ID` が `kan-game-local` を見つけられなくなる
  - vite に残っていると、環境ごとのファイル（`.dev.vars.<env>`、`.env.<env>`）も読まれ、下の vars の衝突の検出から漏れる（kan/nyoro-rin 637bba6）
- ID 基盤のポートは起動のたびに空いているものを選び、ポータルの URL に環境変数で渡す。Vite へ移る前のゲームは、API のポートも同じように選んで Vite の proxy に渡す
- Worker のデバッガーのポートは、`wrangler dev` の `--inspector-port` から `cloudflare({ inspectorPort })` へ移る。dev.mjs から環境変数で渡す
- 画面のオリジンは `ALLOWED_ORIGINS` でゲームの Worker と ID 基盤へ渡す（NYORO-RIN）。ID 基盤へは `cf dev --mode local -- --var ALLOWED_ORIGINS:<オリジン>` で渡す。ゲームの Worker へは、`cloudflare({ config })` で `vars` を上書きして渡す。この関数はビルドのときにも呼ばれるので、`command === 'serve'` のときだけ渡す（Vite へ移る前は `--var`）。`.dev.vars` にオリジンを書き足さない
- **vite-plugin の dev では、ゲームの repo のファイルにある vars が `cloudflare({ config })` の vars より優先される。** `wrangler dev --var` とは逆になる。同じ名前があると、dev.mjs が渡す値は警告なしに使われない（kan/tako-sen#40、989c7fa で分かった）
  - 読まれるのは `.dev.vars` で、これが無いときは `.env`、`.env.local`、`process.env` の値が使われる（wrangler の `getVarsForDev`）
  - ゲームの dev.mjs は、自分が渡す名前（`ALLOWED_ORIGINS`、`ID_PUBLIC_KEYS` など）がこれらのファイルにあれば、名前とファイルを出して止まる。同じ名前の環境変数は、vite の子プロセスへ渡す環境から消す
  - 検出で見るのは、vite が実際に読むファイルだけにする（`getVarsForDev` と同じ規則）。`.dev.vars` があれば、空でもそれだけを見る。無ければ `.env`、`.env.local` の順に読み、後の値が勝つ。行は dotenv と同じに解釈する（`export KEY=...` の行も見る。同じ名前が何度も出たら最後の値を採る）。NYORO-RIN は dotenv の `parse` で読んでいる（kan/nyoro-rin 637bba6）
  - TAKO-SEN はこの形で入れた。渡す vars は 1 つの環境変数（`TAKO_DEV_VARS`）に JSON でまとめ、`vite.config.ts` で読む
- roji が使える環境では `npm run dev:roji` で起動する。roji の URL とポータル（`localhost`）はホストが違うので、ID の Cookie を共有しない。ポータルを通して確かめるときは `npm run dev:all` で起動する

## テスト

- コア: ルール、Solver、Generator、難易度、保存の形式。Generator の版ごとの盤面は固定ハッシュのテストで守る
- Worker: `@cloudflare/vitest-plugin` で、Workers のランタイム（workerd）の上で動かす。設定は kan/game の `vitest.config.ts` と同じ形で、`cloudflareTest()` に `wrangler.jsonc` を読ませ、マイグレーションは `readD1Migrations` と `applyD1Migrations` で当てる。kan/game は #23 から `cloudflare.config.ts` を読ませている。コアと画面のテストは、vitest の別の project にして Node で動かす
  - kan/game、TAKO-SEN、NYORO-RIN、vegtab はこの方式になっている。TAKO-SEN と NYORO-RIN は、以前は `wrangler` の `getPlatformProxy` で D1 だけを用意して Node で動かしていて、この方式へ移した（kan/tako-sen#32、kan/nyoro-rin#15）。両ゲームとも `cloudflareTest()` にはテスト用の `tests/wrangler.jsonc` を読ませ、Worker のテストのファイルを `worker` の project に列挙している
  - API を呼ぶ補助（`call`、`post`、env の差し替え）は 1 つのファイルにまとめる（kan/game の `test/helpers.ts`、NYORO-RIN の `tests/worker-env.ts`）
  - 注意は kan/game の AGENTS.md の「テスト」と「開発上の知見」にある。たとえば、旧名の `@cloudflare/vitest-pool-workers` を入れない。ローカル（miniflare）の Rate Limiting の数は、テストファイルをまたいで共有され、毎分 0 秒に 0 へ戻る
- ID: `kan-game/testing/*` の偽物と Cookie で、本物と同じ経路を通す。認証を差し替えるモックだけで済ませない
- テスト用の `wrangler.jsonc` の `database_id` は、本物の ID でなくダミー（`00000000-...`）にする
- 退会: `ACCOUNT_TABLES` の網羅、退会済みの ID の書き込みを断ること、何度呼んでも同じ結果になること

## CI、依存、セキュリティ

| ファイル | 内容 |
|---|---|
| `.github/workflows/ci.yml` | `format:check`、型検査（`vue-tsc --noEmit`）、テスト、build。デプロイは CI に入れない |
| `.github/workflows/verify-lockfile.yml` と `actions.lock` | action の commit を固定し、lockfile を検査する。`uses:` を変えたら `gh actions-lock` を実行する |
| `.github/dependabot.yml` | npm と GitHub Actions を週に 1 度、まとめて出す。cooldown は npm が 7 日（メジャーは 14 日）、actions が 3 日 |
| `SECURITY.md` | 脆弱性の報告先（非公開の脆弱性報告） |

- `package.json` に次を置く
  - `engines.node`（`>=22.18`。`.ts` を node で直接実行するため）
  - `cf-typegen`（`wrangler types --strict-vars=false`）
  - `deploy:dev` / `deploy:production`（build → マイグレーション → deploy）
- 型検査の対象に `scripts/**/*.ts` と `*.config.ts` も入れる
- repo は公開している。issue、コミット、PR に、プレイログや感想の本文、ID の一部を載せない

## 新しいゲームを足す手順

1. ゲームの repo を NYORO-RIN の構成で作り、`kan-game` を依存に入れる（「依存として入れる」の節）
2. `wrangler.jsonc` に、ローカル、dev、本番の 3 つの環境を書く（上の表）。`GameService` を `src/worker/main.ts` から export する
3. D1（`<game>-dev`、`<game>-prod`）を作り、dev の Worker を出す
4. kan/game の `cloudflare.config.ts` の `dev` の mode の `games` に `GAME_<名前>: "<ゲームの Worker>"` を足し、`allowedOrigins` にオリジンを足して出す。`games` から、entrypoint `GameService` への service binding と `GAMES` への列挙が作られる。**ゲームの Worker を先に出す。** binding の先が無いと、退会が毎回 `503 deletion_incomplete` になる
5. dev のポータルで退会し、ゲームの D1 の `deleted_accounts` に行が入ることを確かめる
6. 本番も 3〜5 と同じ順で行う。ローカルの kan/game（`cloudflare.config.ts` の mode を付けないとき）にも binding を足すかを決める
7. kan/game のポータルに載せる: `public/index.html` のゲームの一覧、`public/assets/lib.js` の `GAME_HOSTS`、`public/assets/games/<game>.svg` のアイコン。同じ内容を `src/games.ts`（`kan-game/games`）にも足し、CHANGELOG に書いてリリースする。ゲームの一覧には、本番に出したゲームだけを載せる
   - リリースしたら、ほかのゲームの `kan-game` の版を上げる。上げるまで、ほかのゲームの姉妹作の並びに出ない
8. kan/game のプライバシーポリシー（`public/privacy.html`）の「ゲームごとの記録」と「公開される情報」に、そのゲームの分を足す。本文を変えるのは利用者が承認してからで、改定は「12. 改定」に従って知らせる
9. 鍵の入れ替えの手順（ID_DESIGN.md「鍵の管理」）の対象に、そのゲームの `ID_PUBLIC_KEYS` が入ったことを確かめる

kan/game の設定を変える作業は、ゲームの repo の作業とは分けて、利用者に確かめてから行う。本番へのデプロイ、リモートの D1 への書き込み、secret の登録も同じ。

## ゲームの間で共通にする部品

ゲームの間でほぼ同じコードは、写しを広げる代わりに、共通のライブラリとして整える（kan/game#3、2026-11-16 と 2026-11-21 に決めた）。片方で直してもう片方へ issue で戻す運用では、戻すたびに移す先でレビューを受け、写しの中身がさらに分かれるため。写しの版の記録と、写し元とのずれの検出は、依存の版で表されるので要らなくなる。

| 層 | 例 | 扱い |
|---|---|---|
| ID の契約 | `token.ts`、`rpc.ts`、`testing/`、名前の規則 | 入れた（パッケージ `kan-game` の 1.0.0）。kan/game 自身も同じファイルを使う |
| Worker の部品 | Cookie の検証と `deleted_accounts`、`json()` / `readJsonBody`、回数の制限の枠、`deleteAccount` の骨格、`ACCOUNT_TABLES` の網羅テストの補助 | 入れる。素の `fetch` とルートの表から使う形だけを作る（Hono から使う形は作らない） |
| 画面と build の部品 | `install.ts`、`stale-chunk.ts`、`browser-storage`、`Outbox<T>`、`licenses-plugin`、`check-sw-licenses` | ロジックは入れる。Vue のコンポーネント（`InstallSteps.vue` など）は、ゲームごとの文面を slot や props で受けられるものだけを入れる。Pinia や vue-i18n などには依存させない |

パズルのコアと、ゲームごとの画面は入れない。

- Worker と画面の部品は、ゲームの間のずれ（次の節）を直してから移す。ずれたまま移すと、どちらの実装を正にするかを、移す作業の途中で決めることになる
- ID 基盤と関係のない部品の置き場所（kan/game の中か、別の repo か）は、移すときに決める。npm の git の依存は repo の中のサブディレクトリを指せないので、kan/game の中に置くなら、今の `kan-game` に入れるか、npm に公開する
- build せず、TypeScript のソースのまま配る。install の script（`prepare` など）で build させない

## ゲームの間で残っているずれ

それぞれの repo に issue を立てた。直したらこの表から消す。2026-11-16 の比較で見つけたもの（kan/tako-sen#23〜#32、kan/nyoro-rin#11〜#15）は、2026-11-22 までにすべて閉じた。

| repo | issue | 内容 |
|---|---|---|
| kan/game | #5 | Worker と画面の部品を共通のライブラリに移す |
