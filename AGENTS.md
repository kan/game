# kan-game — Agent 向け開発ガイド

kan-game.app のポータルと、各ゲームが共通に使う匿名 ID の基盤（ID 基盤）を 1 つの Cloudflare Worker で提供するリポジトリ。
利用するゲームは TAKO-SEN（`~/tako-sen`）、Vege-Table（`~/vegtab`）、NYORO-RIN（`~/nyoro-rin`）。

**ゲームの側の構成と実装の注意は [`docs/GAME_GUIDE.md`](docs/GAME_GUIDE.md) にまとめてある。** 新しいゲームを足すとき、ゲームとの契約（ゲームへ配るパッケージ、RPC、退会）を変えるときは読む。ゲームの作りが変わったら、`GAME_GUIDE.md` も直す。

## 仕様の参照先

**ID 基盤の仕様は [`docs/ID_DESIGN.md`](docs/ID_DESIGN.md) を正とする。** API、Cookie の形式、鍵の管理、D1 のスキーマ、各操作の流れを実装する前に必ず読む。
方針の正本は TAKO-SEN の `docs/NEXT_PHASE.md`「本番リリース計画（kan-game.app への移行）」で、作業段階（R0〜R6）と完了条件もそこにある。

- 仕様をこのファイルへ書き写さない。このファイルにはコードの構成、規約、開発上の知見だけを書く
- 設計書にない判断を実装で加えたら、設計書の該当箇所に「（本書で追加）」と付けて追記する（例: 退会済みの ID への `410 id_deleted`）
- 実装の都合で設計書と食い違いそうなときは、勝手に方針を変えずに利用者へ確認する
- 本番環境（`kan-game.app`）の作成、更新、移行データの取り込み、R4 より前に空へ戻す手順は [`docs/DEPLOY_PROD.md`](docs/DEPLOY_PROD.md) にある。**本番への操作（デプロイ、D1 への書き込み、secret の登録）は、利用者の承認を得てから行う**

## 技術構成とコマンド

TypeScript、Cloudflare Workers、D1、Workers Rate Limiting、Vitest（`@cloudflare/vitest-plugin`）。外部のランタイム依存は持たない。Worker の設定は `cloudflare.config.ts` に書き、[cf](https://developers.cloudflare.com/cf/) で起動とデプロイをする。cf は build と dev を wrangler に任せる（Wrangler bundler の経路。Vite は入れない。#16、#23）。

| コマンド                                           | 用途                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `npm test`                                         | テスト（Workers のランタイム上で、ローカルの D1 に対して実行）               |
| `npm run typecheck`                                | 型を作り直してから型検査（`cf-typegen` → `tsc --noEmit`）                    |
| `npm run format`                                   | Prettier で整形（`docs/` と生成ファイルは対象外）                            |
| `npm run format:check`                             | Prettier で整形済みかを検査する（対象は `format` と同じ）                    |
| `npm run cf-typegen`                               | `cf workers types`。`.cloudflare/types/index.d.ts`（git の対象外）を作り直す |
| `npm run generate-key`                             | 署名鍵（P-256）を作る。`-- --dev-vars` でローカル用の `.dev.vars` を書く     |
| `npm run dev`                                      | `cf dev --mode local`（`http://localhost:8787`）                             |
| `npm run db:migrate:dev` / `db:migrate:production` | リモートの D1 にマイグレーションを当てる（本番は利用者の承認を得てから）     |
| `npm run db:migrate:local`                         | ローカルの D1 にマイグレーションを当てる                                     |
| `npm run deploy:dev`                               | `dev.kan-game.app` へデプロイ（`cf deploy --mode dev --no-provision`）       |

変更後は `npm run typecheck`、`npm test`、`npm run format:check` を通す。`.github/workflows/ci.yml` が main への push と PR で同じ 3 つを回す。ほかに `tagpr-subtree` ジョブが、`scripts/tagpr/` と tagpr の workflow が呼ぶ commit の一致を確かめる（「リリース（tagpr）」を参照）。デプロイは CI に入れず、手元で行う。依存の更新は Dependabot（`.github/dependabot.yml`）が npm と GitHub Actions のそれぞれで週に 1 度、1 本の PR にまとめて出す。

**変更は main へ直接 push せず、ブランチを切って PR で入れる**（ルートに `.tagpr` がある）。tagpr はマージされた PR からリリース PR を組み立てるので、main へ直接 push した変更はリリースの組み立てから漏れる。ブランチの push、PR の作成、マージは利用者の承認を得てから行う。マージは squash で行い、`scripts/tagpr/` の subtree を取り込んだ PR だけはマージコミットにする。リリースの手順は「ゲームへ配るパッケージ」の「リリース（tagpr）」にある。

action の `uses:` は完全な版のタグ（`@v7.0.1`）で書き、実際に動く commit は `.github/workflows/actions.lock` が固定する。lockfile は手で編集しない。`uses:` を変えたら repo のルートで `gh actions-lock` を実行し、workflow と一緒にコミットする。lockfile は `verify-lockfile.yml` が検査する。運用の正本は kan/dotfiles の `docs/github-actions.md`。

## ファイル構成

| パス                                | 責務                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`                      | Worker の本体。default export の `WorkerEntrypoint`（HTTP、定期実行、ゲーム向けの RPC `getName` / `registerName`）。**entrypoint 以外を export しない**（workerd が名前付き export を entrypoint の候補として扱うため）                                                                             |
| `src/router.ts`                     | ルーターの `handleFetch` と `ID_ROUTES`。`POST` 以外と許可外の `Origin` を断り、Cookie を検証して handler に渡す                                                                                                                                                                                    |
| `src/names.ts`                      | 名前の取得と登録                                                                                                                                                                                                                                                                                    |
| `src/name-rules.ts`                 | 名前の規則（TAKO-SEN の規則を写したもの）。ゲームへ配る。何も import しない                                                                                                                                                                                                                         |
| `src/games.ts`                      | ゲームの一覧（タイトル、説明、ホスト、アイコンの SVG）と、姉妹作とポータルの URL。ゲームが画面に姉妹作への導線を置くために使う。ゲームへ配る。何も import しない。ポータルの写し（`public/index.html`、`lib.js` の `GAME_HOSTS`、`public/assets/games/`）との一致は `test/games.test.ts` が確かめる |
| `src/account.ts`                    | 退会。`GAMES` に列挙した binding の `deleteAccount` を順に呼んでから ID を消す。`deleting` のまま残った ID を定期実行でやり直す `retryDeletions`                                                                                                                                                    |
| `src/rpc.ts`                        | ゲームとの RPC の契約の型（`IdRpc` / `RegisterNameResult` / `GameService`）。何も import しない                                                                                                                                                                                                     |
| `src/http.ts`                       | JSON の応答（`Cache-Control: no-store` 付き）、エラーの応答、`Origin` の確認、Cookie の組み立て、クライアントの IP                                                                                                                                                                                  |
| `src/keys.ts`                       | 署名鍵と公開鍵の読み込み。isolate ごとに 1 回だけ import してキャッシュする。署名鍵の `kid` が公開鍵の一覧に無ければ失敗させる                                                                                                                                                                      |
| `src/token.ts`                      | JWT（ES256）の署名と検証、Cookie ヘッダーの解析（同名の Cookie はすべて検証する `verifyIdCookie`）                                                                                                                                                                                                  |
| `src/id.ts`                         | handler の型と文脈（`IdHandler` / `IdContext` / `AuthedIdContext`）、要 ID の API を包む `requireId` と `requireActiveId`、ポータル限定の API を包む `portalOnly`、ID の行を引く `findId` と `resolveAccount`（退会済みなら `410`）、Cookie を設定して `{ id, name, status }` を返す `idResponse`   |
| `src/codes.ts`                      | 利用者が入力するコード（32 種の文字）の生成と正規化、秘密の値の SHA-256（`hashSecret`）                                                                                                                                                                                                             |
| `src/redeem.ts`                     | 3 つの入力の API に共通の流れ（`redeemHandler`）。頻度制限、本文の解析、ID の切り替え                                                                                                                                                                                                               |
| `src/session.ts`                    | `POST /api/id/session`（ID の発行と延長）                                                                                                                                                                                                                                                           |
| `src/transfer.ts`                   | 引き継ぎコードの発行と入力                                                                                                                                                                                                                                                                          |
| `src/recovery.ts`                   | 復旧コードの発行と入力（ポータル限定）                                                                                                                                                                                                                                                              |
| `src/migration.ts`                  | 引き継ぎ用トークンの入力。トークンの登録は移行の作業で D1 へ直接行う                                                                                                                                                                                                                                |
| `src/maintenance.ts`                | 期限切れの引き継ぎコードと引き継ぎ用トークンを消す（1 日 1 回の定期実行）                                                                                                                                                                                                                           |
| `migrations/`                       | D1 のスキーマ。設計書の全テーブルを `0001_initial.sql` に持つ                                                                                                                                                                                                                                       |
| `public/`                           | ポータルの画面（Workers Static Assets）。トップ（`index.html`）、アカウント画面（`account.html`）、利用規約とプライバシーポリシー、404、`_headers`（CSP など）                                                                                                                                      |
| `public/favicon.svg` ほか           | アイコン（デフォルメしたゲームコントローラ）。`favicon.svg` が元で、`favicon-32.png` と `apple-touch-icon.png`（180px）はそこから描き出したもの。ヘッダーのロゴにも `favicon.svg` を使う。描き直したら PNG も作り直す                                                                               |
| `public/assets/games/`              | トップのゲームの一覧に出す各ゲームのアイコン。`tako-sen.svg` は TAKO-SEN の `public/tako.svg`（55bc12e）の写しで、TAKO-SEN がアイコンを変えたら写し直す。同じ SVG を `src/games.ts` も持つ。ゲームの一覧には、本番の `kan-game.app` に出したゲームだけを載せる                                      |
| `public/assets/lib.js`              | 画面の処理のうち DOM に触れない部分（API の呼び出し、エラーの文言、コードの区切り、入力したコードの種類の判定）。`test/portal-lib.test.ts` で試す。今はポータル専用で、ゲームへ配るファイル（`src/token.ts` など）とは扱いが違う                                                                    |
| `public/assets/account.js`          | アカウント画面の動作（引き継ぎコード、復旧コード、コードの入力、退会）                                                                                                                                                                                                                              |
| `scripts/generate-signing-key.mjs`  | 鍵の生成                                                                                                                                                                                                                                                                                            |
| `scripts/generate-test-vectors.mjs` | `test-vectors/id-token.json` の生成（`npm run generate-vectors`）。いつ実行するかは「実装の規約」を参照                                                                                                                                                                                             |
| `scripts/tagpr/`                    | kan/tagpr-scripts の git subtree（リリースの処理）。手で編集しない。「ゲームへ配るパッケージ」の「リリース（tagpr）」を参照                                                                                                                                                                         |
| `.tagpr` と `CHANGELOG.md`          | tagpr の設定と、パッケージ `kan-game` の変更履歴                                                                                                                                                                                                                                                    |
| `test-vectors/id-token.json`        | `src/token.ts` の検証の結果を固定するテストベクター。照合の仕方は `test/vectors.test.ts`。ゲームへ配る                                                                                                                                                                                              |
| `testing/`                          | ゲームがテストに使うファイル。`fake-id-platform.ts`（`IdRpc` の偽物）と `test-id-cookie.ts`（テスト用の鍵と Cookie）。本物との一致は `test/testing-kit.test.ts` で確かめる。ゲームへ配る                                                                                                            |
| `test/`                             | テストと、テスト用の型（`env.d.ts`）、マイグレーションの適用（`apply-migrations.ts`）                                                                                                                                                                                                               |
| `cloudflare.config.ts`              | Worker の設定（cf）。mode ごとに書く。`local`、mode なし、`test` がローカル用、`dev` が `dev.kan-game.app` 用、`production` が `kan-game.app` 用。ほかの mode は throw する                                                                                                                         |
| `wrangler.config.ts`                | cf が wrangler に任せる build の設定（ポータルの `public/` の場所）                                                                                                                                                                                                                                 |
| `.cloudflare/`                      | cf の生成物と状態（`types/` の型、`state/` のローカルの D1 など、`output/` の build）。git の対象外                                                                                                                                                                                                 |

## 実装の規約

- ゲームへ配るファイルの規則は「ゲームへ配るパッケージ」の節にある
- **`src/token.ts` は Web Crypto 以外に依存させない。** 各ゲームが Cookie の検証に使うため（設計書「鍵の管理」）。`src/` の他のファイルや npm のパッケージを import しない
  - テストベクターを作り直すのは、`src/token.ts` の検証の結果が変わる変更をしたときと、ベクターのケースを足すときだけにする
  - 秘密鍵は生成時だけ使って捨てるので、ケースを 1 つ足すだけでも全トークンと公開鍵が入れ替わる。それ以外の理由（整形や、ただの再実行）では作り直さない
- **`src/rpc.ts`、`src/name-rules.ts`、`src/games.ts` は何も import しない。** 各ゲームが `ID` binding の型付けと `GameService` の実装に、画面とゲームの Worker が名前の確認に、画面が姉妹作への導線に使うため
- ゲームの一覧（タイトル、説明、ホスト、アイコン）を変えるときは、`src/games.ts` とポータルの写し（`public/index.html`、`public/assets/lib.js` の `GAME_HOSTS`、`public/assets/games/<id>.svg`）を両方直す。ポータルはビルドを持たず TypeScript を読めないので写しを持つ。片方だけ直すと `test/games.test.ts` が落ちる。`src/games.ts` を変えたら CHANGELOG に書き、ゲームに版を上げてもらうまで、ゲームの姉妹作の並びには出ない
- `testing/` のファイルは、パッケージに入るファイル（`src/rpc.ts`、`src/name-rules.ts` など）だけを相対パスで import してよい
  - 名前の規則や RPC の結果（`src/name-rules.ts`、`src/names.ts`）を変えたら、`testing/fake-id-platform.ts` の偽物も合わせて直し、契約テストのケースを足す。契約テストは同じケースを本物と偽物に流して結果を比べるので、片方だけ直すと落ちる
  - トークンの形式（`src/token.ts` の `signIdToken`）を変えたら、`testing/test-id-cookie.ts` も合わせる
- ゲームを足すときは、`cloudflare.config.ts` の mode ごと（`dev` と `production`）の `games` に、`GAME_<名前>: "<ゲームの Worker>"` を両方書く。service binding と環境変数 `GAMES` への列挙は、`games()` がここから作る。ローカル（`local`、mode なし、`test`）の `GAMES` は空にしてあり、ローカルで退会の連携を確かめるときだけ `games({ ... })` に替える。`GAMES` に列挙した binding が無いと退会は失敗する。足す順序とポータル、プライバシーポリシーの更新は `docs/GAME_GUIDE.md`「新しいゲームを足す手順」にある
- `/api/id/*` の API は `src/router.ts` の `ID_ROUTES` に足す。`POST` の限定、`Origin` の確認、鍵の読み込み、Cookie の検証はルーターが行うので、handler で繰り返さない
  - 要 ID の API は `requireId(handler)` で包んで登録する。`401 no_id` と `410 id_deleted` は `requireId` が返し、handler は ID の行（`context.account`）を受け取る。退会の途中の ID を断る API は `requireActiveId` で包む（`409 id_deleting` も返す）
  - それ以外の handler は `context.claims`（検証済みの Cookie、無ければ null）を受け取る。その ID が退会済みかは確かめていないので、要るなら `resolveAccount` を呼ぶ
  - ポータルだけが呼べる API（復旧コード、退会）は `portalOnly(...)` で包む。要 ID でもある API は `portalOnly(requireId(handler))` の順にする
  - 許可するオリジンは `PORTAL_ORIGIN`（常に許可）と `ALLOWED_ORIGINS`（ゲームのオリジン）。ポータルのオリジンを `ALLOWED_ORIGINS` に重ねて書かない
- 入力の API（redeem）は `redeemHandler` に、API 名、本文のフィールド名、正規化（`parse`）、ID の引き方（`resolve`）を渡して作る。1 回限りの値は、見つける文と同じ文で、ID が active のときだけ消費する。active でない ID は `redeemHandler` が断る
- 退会の途中（`deleting`）の ID は、ほかの端末へ広げない。コードの発行は `requireActiveId` で `409 id_deleting` として断り、入力は `400 invalid_code` で断る
- Cookie を設定して `{ id, name, status }` を返す API（session と 3 つの redeem）は `idResponse` で応答を組み立てる。署名と `Set-Cookie` を handler ごとに書かない
- 入力の API（redeem）の頻度制限は、1 つの binding `REDEEM_RATE_LIMITER` を共有し、キーを `<API 名>:<IP>` にして API ごとに数える（設計書の上限が 3 種とも 5 回 / 60 秒のため）。制限の確認は本文を読む前に行い、誤ったコードの試行も数える
- 利用者が入力するコードは `src/codes.ts` の `randomCode` と `normalizeCode` で作り、受け付ける
- エラーは `error(status, code)` で `{ "error": "<code>" }` を返す。コードは設計書の名前（`origin_not_allowed`、`no_id`、`rate_limited` など）に合わせる
  - エラーのコードは `src/http.ts` の型 `ErrorCode` にまとめてある。コードを足すときは `ErrorCode` に足す。画面の文言（`public/assets/lib.js` の `ERROR_MESSAGES`）が無いと、`test/portal-lib.test.ts` の型検査が落ちて気付ける
  - 入力したコードの正規化（区切りや全角の扱い）と長さを変えたら、`lib.js` の `redeemPath` も合わせる。`test/portal-lib.test.ts` が、サーバーの `normalizeCode` と判定が一致するかを確かめている
- ポータルの画面
  - フレームワークとビルドを使わず、素の HTML と JavaScript（ES modules）で書く。型は JSDoc で付け、`tsconfig.public.json` で検査する（`npm run typecheck` が両方を回す）
  - **インラインの `<script>` と `style` 属性を書かない。** `public/_headers` の CSP が `'self'` 以外を許さないため
  - ID（UUID）を画面に出さない。TAKO-SEN と同じく、認証の ID は表示しない
  - 画面は起動時とオフラインからの復帰時に `POST /api/id/session` を呼ぶ（`lib.js` の `startSession`）
  - 利用規約（`terms.html`）とプライバシーポリシー（`privacy.html`）の制定日は 2026 年 10 月 19 日。**本文を変えるのは、利用者が承認してから。** 変えたら、規約は第 9 条、ポリシーは「12. 改定」に従って知らせる
  - 検索エンジンに載せないのは dev だけ（`_headers` の `https://dev.kan-game.app/*`）。404 ページは `<meta name="robots" content="noindex">` を持つ
  - プライバシーポリシーは実装の事実（Cookie の名前と期限、保存する項目、公開される項目、退会で消えるものと残るもの、ログとバックアップの保持期間）を書いている。これらを変えたら、ポリシーの該当箇所も直す。ゲームを足したら「ゲームごとの記録」と「公開される情報」に、そのゲームの分を足す
- 時刻は Unix エポックからのミリ秒の整数で D1 に持つ。JWT の `iat` と `exp` だけは秒
- 鍵は `loadKeys(env)` から取る。リクエストごとに `importKey` しない
- 頻度の制限は IP（`CF-Connecting-IP`）単位。発行の制限は新しい ID を作るときだけ数え、延長では数えない
  - ヘッダーが無いリクエストは、すべて `unknown` という 1 つのキーで数える。ゲームの Worker が `/api/id/*` を中継するとき、元のリクエストのヘッダーを落とすと全ゲームの新規の利用者が 1 つの枠を共有し、すぐ `429` になる。中継の作り方は `docs/GAME_GUIDE.md`「`/api/id/*` の中継」にあり、元のリクエストをそのまま渡す

## ゲームへ配るパッケージ

この repo のルートの `package.json` は、ゲームへ ID の契約を配るパッケージ `kan-game` を兼ねる（kan/game#3）。ゲームは `"kan-game": "github:kan/game#semver:^1.0.0"` の形で依存に書き、`kan-game/token` のように import する。npm の git の依存は repo の中のサブディレクトリを指せないので、パッケージをルートに置いている。ゲーム側の使い方は `docs/GAME_GUIDE.md`「ID 基盤との接続」にある。

| 公開する名前                   | ファイル                     |
| ------------------------------ | ---------------------------- |
| `kan-game/token`               | `src/token.ts`               |
| `kan-game/rpc`                 | `src/rpc.ts`                 |
| `kan-game/name-rules`          | `src/name-rules.ts`          |
| `kan-game/games`               | `src/games.ts`               |
| `kan-game/testing/*`           | `testing/` の 2 つ           |
| `kan-game/test-vectors/*.json` | `test-vectors/id-token.json` |

- 公開するファイルは `package.json` の `exports` と `files` の両方に書く。`files` に無いファイルは、ゲームの `node_modules` に入らない。`exports` の行が `files` に入っていることは `test/package.test.ts` が確かめる。足したら `npm pack --dry-run` で入るファイルも確かめる
- **配るファイルから、パッケージに入らないファイル（`src/` の他のファイル）や npm のパッケージを import しない。** ゲームの側で import を解決できず、build とテストが失敗する
- build せず、TypeScript のソースのまま配る。**`prepare` などの install の script を足さない。** git の依存に `prepare` があると、npm はゲームの install のたびに kan/game の devDependencies を入れて script を走らせる。npm 11 は install script を承認制にしているので、止められるおそれもある
- 版は `package.json` の `version` と tag `v<version>` で表す。`production` と `production-*` の tag はデプロイの印で、パッケージの版とは関係ない（tagpr は `v` で始まる tag だけを数える）
  - 版の上げ方は semver に従う。ゲームが import している名前を消す、型を狭める、検証の結果を変えるときはメジャーを上げる
  - ゲームは版ごとに順に上げるので、古い版を使うゲームが残っている間も、ID の契約（Cookie の形式、RPC のメソッドと結果）は互換を保つ。互換の無い変更は、全ゲームの上げる順番を決めてから入れる

### リリース（tagpr）

版は [tagpr](https://github.com/Songmu/tagpr) で出す（kan/game#6）。処理は [kan/tagpr-scripts](https://github.com/kan/tagpr-scripts) の共通の workflow とスクリプトで、`scripts/tagpr/` に `git subtree` で取り込んでいる。各段の挙動と、run が失敗したときの扱いの正本は tagpr-scripts の README「The tagpr workflow」。

1. main へのマージのたびに `.github/workflows/tagpr.yml` がリリース PR を作り直す。`CHANGELOG.md` の `## [Unreleased]` が空なら何もしない
2. 版は既定で patch。`enhancement` の PR がマージされていれば minor。リリース PR に `tagpr:minor` / `tagpr:major` を付けても上げられる（`tagpr-label.yml` がラベルの変化でリリース PR を作り直す）
3. **リリース PR のマージがリリースの実行にあたる。版の bump と同じく、利用者の指示があってからマージする。** tagpr の run が赤のリリース PR はマージしない。リリース PR は GITHUB_TOKEN で作られるので、`ci.yml` などの PR の CI は走らない（検査結果が付かないのは正常）。リリース PR が変えるのは `package.json`、`package-lock.json`、`CHANGELOG.md` だけ。リリース PR も squash でマージする（マージコミットにするのは subtree を取り込んだ PR だけ）
   - 最初のリリース PR（v1.0.1、#11）では、tagpr が `.github/release.yml` も足した。GitHub が自動で作るリリースノートから `tagpr` ラベルの PR を除く設定で、tagpr が足したものなので消さずに置く。この repo の Release は `.github/workflows/release.yml` が CHANGELOG から作るので、この設定は使われない
4. マージ後の run がタグを打ち、そのタグで `.github/workflows/release.yml` を起動する。`release.yml` はタグが annotated か、`package.json` の版と合うか、main の上にあるかを確かめ、CHANGELOG の節を本文にして GitHub Release を作る

- **`package.json` の `version` と、CHANGELOG の版の節を手で書かない。** リリース PR で tagpr と `scripts/tagpr/release-prepare.mjs` が書く。tag も手で打たない
- **`CHANGELOG.md` の `## [Unreleased]` に行を足すのは、ゲームへ配るファイル（上の表のファイルと `package.json` の `exports` / `files`）を変える PR だけ。** 節が空なら tagpr は走らない。ポータルや ID 基盤の内部だけの変更で版が上がって、ゲームに中身の変わらない更新が届くことはない。節の中は小見出し（`### Added` / `### Changed` / `### Fixed` など）で分ける。書式の制約（節の中のリンクはインラインで書く、など）は tagpr-scripts の README「What the CHANGELOG has to look like」を正本にする
- **配る名前を足す変更（minor を上げる変更）は、その PR に `enhancement` ラベルを付ける**（`.tagpr` の `minorLabels`）。付けなければ tagpr は patch を提案する
- **`scripts/tagpr/` を手で編集しない。** 変更は kan/tagpr-scripts で行う。取り込みは `git subtree pull -S --prefix=scripts/tagpr https://github.com/kan/tagpr-scripts.git <commit> --squash` で行う。手順の正本は tagpr-scripts の README「Changing it」
  - 取り込んだ PR で、`tagpr.yml` と `tagpr-label.yml` の `uses: kan/tagpr-scripts/...@<SHA>` を取り込んだ commit へ上げる。`ci.yml` の `tagpr-subtree` ジョブ（`verify-subtree.mjs`）が食い違いで落ちる。Dependabot はこの行を上げない（`dependabot.yml` の `ignore`）
  - subtree を取り込んだ PR はマージコミットでマージする（「技術構成とコマンド」の PR 運用の段落）。理由は tagpr-scripts の README「Changing it」
- `v1.0.0` は tagpr を入れる前に手で打った。その commit には `CHANGELOG.md` が無いので、`release.yml` では Release を作れない

## テスト

- `vitest.config.ts` が実行のたびに鍵ペアを 3 つ生成し、binding として渡す。現在の署名鍵、ローテーションで退いた鍵（公開鍵だけ `ID_PUBLIC_KEYS` に残る）、未知の鍵。**秘密鍵をリポジトリに置かない**
- 環境変数は `cloudflare.config.ts` のローカル用の設定（Vitest の mode は `test`）を読み、`vitest.config.ts` の `miniflare.bindings` で開発環境の値に上書きしている
- マイグレーションは `test/apply-migrations.ts`（setupFiles）が `applyD1Migrations` で適用する
- HTTP の API は `handleFetch(request, { ...env, ...overrides })` で直接呼ぶ（`test/helpers.ts` の `call`）。`CF-Connecting-IP` と env の一部を差し替え、偽の `GAME_*` binding を足せるため。リクエストの組み立ての補助も `test/helpers.ts` にある
- RPC は `import { exports } from "cloudflare:workers"` の `exports.default` から呼ぶ。ゲームの `ID` binding と同じく、本物の RPC を通る。`IdPlatform.fetch` の配線も `test/entrypoint.test.ts` で `exports.default.fetch` を通して確かめる
- 見えない文字（結合文字、異体字セレクタなど）は、ソースとテストに文字そのものを書かず `\u{3099}` の形で書く
- Rate Limiting の binding はテストの間（ファイルをまたいでも）で数を共有し、数は実行の後も最長 60 秒残る。**固定の IP を書かない。** 同じ IP で何度も呼ぶテストは `uniqueIp()` で IP を作る（`apiRequest()` は呼ぶたびに `uniqueIp()` を使う）
  - **1 つの窓の中で積み上げた数に結果が左右されるテストは、最初の 1 回の直前に `await avoidRateLimitRollover()` を呼ぶ。** 上限まで呼んで次が断られることを確かめるテストがこれにあたる。呼ばないと、テストが分の境目をまたいだときに数が 0 に戻り、断られるはずの呼び出しが通って落ちる（「開発上の知見」）
- テスト用の binding を足したら `test/env.d.ts` に型を足す

## 開発上の知見

開発で分かったこと。2026-10-18 に R1 の雛形を作ったときから足している。

- **`@cloudflare/vitest-pool-workers` は `@cloudflare/vitest-plugin` に改名され、旧名は更新されない。** 旧名を入れない。設定は `cloudflareTest()` を Vite のプラグインとして渡す形で、`readD1Migrations` も同じパッケージから import する
- `bindings.text("...")` の型は値のリテラル型になり、テストで値を差し替えられない。`cloudflare.config.ts` の `text()` は `bindings.text<string>(...)` で `string` に広げている（wrangler の頃の `--strict-vars=false` に当たる）
- `cf workers types` の `Env` は、`cloudflare.config.ts` の型から計算される（生成物は `import("../../cloudflare.config")` を参照する）。設定を変えても型を作り直す必要は無く、作り直しが要るのは workerd の版や互換日付を変えたときだけ。全 mode の binding を合わせた型になり、dev と本番にしか無い `GAME_*` も省略可能ではない型になる。`ID_SIGNING_KEY` は `.dev.vars` の有無によらず `string`
- `entrypoint` を文字列で書くと main module の型が推論されず、`exports.default` の型が取れない。`import * as entrypoint from "./src/index.ts" with { type: "cf-worker" }` で渡す（tsconfig の `allowImportingTsExtensions` はこのため）
- テストの実行時に `Missing required secrets: ID_SIGNING_KEY` の警告が出るが、`miniflare.bindings` で渡しているので動作に影響しない。`.dev.vars` があると `Using secrets defined in .dev.vars` と出て読み込まれるが、同じ名前は `miniflare.bindings` が上書きする
- `.dev.vars` の値は `cloudflare.config.ts` の vars より優先される。ローカルの `ID_PUBLIC_KEYS` は `cloudflare.config.ts` では `[]` にしておき、`.dev.vars` で与える（wrangler の頃に `wrangler dev` と curl で、#23 で `cf dev` と curl で確かめた）
- cf の mode は wrangler の env と違い、何も継承しない。mode ごとに Worker の全体を返す（共通の部分は `cloudflare.config.ts` の `shared` と `commonEnv` に、dev と本番の形は `deployed()` にまとめた。`GAMES` は `games` に書いた binding の順に組み立てられる）。Rate Limiting の namespace はアカウント内で mode ごとに別の値にする（ローカル `1001` `1002`、dev `1101` `1102`、本番 `1201` `1202`）。期間は 10 秒か 60 秒しか選べない
- 公開鍵の一覧に署名鍵の公開鍵が無いままデプロイすると、発行した Cookie をどれも検証できず、呼ぶたびに新しい ID ができる。`loadKeys` は、署名鍵の `kid` が `ID_PUBLIC_KEYS` に無ければ失敗させるので、鍵を入れ忘れたまま出すと気付ける。新しい mode を足すときは、`ID_PUBLIC_KEYS` を `[]` から始める
- 1 つのブラウザが同じ名前の Cookie を 2 つ持つことがある（host-only と `Domain=kan-game.app`）。先頭の 1 つだけを見ると、無効な方が有効な方を隠して毎回新しい ID を発行してしまうので、すべてを検証する
- npm 11 は install script を承認制にしており、`npm install` で workerd と esbuild の postinstall が止められる。プラットフォーム別のバイナリは optional dependency として入るので、テストと `cf dev` は動く
- エディタの TypeScript の診断が `tsconfig.json` の `types` を読み直さず、`Env` や `cloudflare:workers` が見つからないと出し続けることがある。`npm run typecheck` の結果を正とする
  - TypeScript 7 の標準ライブラリの型は `node_modules/@typescript/typescript-<OS>-<CPU>/lib/` にある。エディタがこれを読めず、`Promise` や `Response` が見つからないと出すことがある。これも `npm run typecheck` の結果を正とする
- Workers の `Uint8Array.fromBase64` / `toBase64` は実行時に使えるが、TypeScript 7 では型が lib の `esnext` にしかなく、`tsconfig.json` の `lib` は `ES2022`。`src/token.ts` はゲームの tsconfig でも型検査されるので、lib を変えたり型宣言を足したりせず、`btoa` / `atob` で base64url を扱っている
- curl は `http://localhost` でも `Secure` の Cookie を送るので、ローカルの確認に使える
- Chromium は `http://localhost` でも `__Secure-` の Cookie を保存する（2026-10-18 に Playwright で確認、期限は 400 日のまま）。Firefox と Safari は未確認
- Playwright の MCP でブラウザを操作するとき、`page.once("dialog")` で確認ダイアログを処理すると、ツール側がダイアログを横取りして止まることがある。`browser.newContext()` で作ったページに `page.on("dialog", ...)` を付けると処理できる。新しいコンテキストは、別の端末に見立てるのにも使える
- Playwright の MCP は、スクリーンショットなどを repo の `.playwright-mcp/` にしか書けない（git の対象外にしてある）
- パッケージ `kan-game` は、2026-11-21 に NYORO-RIN（`e6e3cc8`）の手元で確かめた。`npm pack` した tarball を入れ、写しをパッケージからの再 export に差し替えると、`vue-tsc`、`vite build`、`wrangler deploy --dry-run`、テストが通った。ライセンス一覧のテストだけは、Worker の import するパッケージに `kan-game` が増えたことで落ちた（`docs/GAME_GUIDE.md` の「依存として入れる」）
- miniflare の Rate Limiting は、窓を `Math.floor(Date.now() / (period * 1000))` で決める。実装は `node_modules/miniflare/dist/src/workers/ratelimit/ratelimit-object.worker.js` にある。窓は壁時計にそろうので、期間 60 秒なら毎分 0 秒にすべてのキーの数が 0 に戻る。数え始めた時刻からの 60 秒ではない。数えるのは別の Durable Object なので、テストの `vi.useFakeTimers()` では止まらない。2026-11-22 に、境目の 15ms 前から 11 回呼ぶと 11 回目も 200 になることを確かめた（kan/game#8）。`test/helpers.ts` の `avoidRateLimitRollover()` は、窓の残りが 2 秒より短ければ次の窓まで待つ

### cf へ移したときに分かったこと（kan/game#23、2026-12-10。cf 1.0.0、wrangler 4.169.0）

- **cf の D1 のコマンドは、データベースを ID でしか受け取らない。** 名前と binding 名は断られる。ID は UUID v4 の形か 32 桁の 16 進でなければならず、`00000000-0000-0000-0000-000000000000` も断られる。ローカルの D1 には作った ID（`00000000-0000-4000-8000-000000000000`）を書き、`cf dev` と `npm run db:migrate:local` が同じ D1 を見るようにしている。ID を書かないと `cf d1 migrations apply` に渡す値が無い
- `cf d1 migrations apply --local` は 2 秒ほどで終わる（kan/fushihara.net#31 の「終了しない」は起きなかった）。`--local` を付けないとリモートへ当てる。`migrations_dir` は `cloudflare.config.ts` に書けないが、既定の `./migrations` と同じなので `--dir` は要らない
- **cf の文書と違い、Wrangler bundler の経路でも `--mode` を使える。** `cf deploy --mode dev --dry-run` は dev の binding で build した。`production` という mode でも警告は出なかった
- **`--mode` が無いと、cf は `CLOUDFLARE_ENV` を mode として読む**（文書は読まないと書いている）。`--mode` があればそちらが勝つ。Vitest の mode は、`CLOUDFLARE_ENV` があっても `test` のまま変わらない。`cloudflare.config.ts` は知らない mode で throw するので、打ち間違いでローカル用の Worker が出ていくことはない。ローカルの script（`dev`、`db:migrate:local`）は `--mode local` を明示し、シェルに残った `CLOUDFLARE_ENV` があっても、dev や本番の設定では起動しない
- `cf deploy` は、オプションを付けないと、ID の無い binding のリソースを作る（`--provision`）。`deploy:*` は `--no-provision` を付け、作らずに失敗させる
- `cf dev` は `.dev.vars` を読み、vars より優先する。定期実行は `curl "http://localhost:8787/cdn-cgi/local/scheduled"` で起動できる（`/cdn-cgi/local/explorer` の画面からも起動できる）
- cf は wrangler と別にログインする（`npx cf auth login`）。未ログインでも `cf dev`、`cf deploy --dry-run`、`cf workers types` は動く。未ログインの `cf auth whoami` は、一時アカウントへのデプロイ（`--temporary-account`）を勧める文を出すが、使わない
- `cf migrate` は、`[required]` の TODO を残したときも終了コード 0 で終わった（文書は 1 と書いている）。`package.json` の末尾の改行を消す
- Vitest は `cloudflareTest({ config: "./cloudflare.config.ts" })` で、`miniflare.bindings`、`readD1Migrations`、`test/apply-migrations.ts` は変えずに動いた

## 進み具合

- 本番環境（R3）: 2026-10-18 に Worker `kan-game`、D1 `kan-game-prod`、カスタムドメイン `kan-game.app` を作った。同日、TAKO-SEN が本番の Worker `tako` を出したので `GAME_TAKO` を足して出し直し、退会で `tako-prod` の `deleted_accounts` へ行が入ることを確かめた。予行の移行データも取り込んで確かめた
- 本番の移行（R4）: 2026-10-19 に済。予行のデータを消し、旧 D1 の 11 人分を取り込み、本番を検索エンジンに載せて規約とポリシーを公開した（`docs/DEPLOY_PROD.md` の 5）。移行期間（引き継ぎ用トークンの期限）の最終日は 2027-01-19

### R1

- 済: Worker と D1 の雛形、`POST /api/id/session`、鍵の生成スクリプト、引き継ぎコード、復旧コード、引き継ぎ用トークンの入力、退会、ゲームとの RPC（名前の取得と登録）、期限切れの行を消す定期実行と止まった退会のやり直し、検証用のテストベクター、テスト
- `dev.kan-game.app` へのデプロイ: 2026-10-18 に済（API、ポータル、規約の下書き）
- TAKO-SEN との接続（R2）: dev の `GAME_TAKO`（Worker `tako-dev` の entrypoint `GameService`）は 2026-10-18 から有効。dev のポータルで退会すると、`tako-dev` の D1 の `deleted_accounts` へ行が入ることを確かめた。本番の Worker `tako`（D1 `tako-prod`）とのつなぎ方は、上の「本番環境（R3）」にある
  - binding の先の Worker が無いまま kan/game を出すと、退会が毎回 `503 deletion_incomplete` になる。ゲームを足すときは、ゲームの Worker を先に出す
- ポータルとアカウント画面: 2026-10-18 に済。ローカルで、Playwright の 3 つのコンテキストを端末に見立てて、引き継ぎ、復旧、退会を確認した
- 利用規約とプライバシーポリシー: 2026-10-18 に下書きを書き、利用者が確かめて直した。2026-10-19（制定日）に本番で公開した
- 実機の 2 端末（iPhone の Safari を含む）での確認: 利用者が済ませた
- 未着手: Firefox と Safari が `__Secure-` の Cookie を `http://localhost` で受け付けるかの確認

段階を進めたらこの節を更新する。
