# kan-game

kan-game.app のポータルと ID 基盤の Worker。
設計は [`docs/ID_DESIGN.md`](docs/ID_DESIGN.md)、方針の正本は TAKO-SEN の `docs/NEXT_PHASE.md`「本番リリース計画（kan-game.app への移行）」にある。

## 構成

| パス                               | 内容                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `src/index.ts`                     | Worker の本体（HTTP、定期実行、ゲーム向けの RPC）                      |
| `src/router.ts`                    | `/api/id/*` のルーター                                                 |
| `src/names.ts`                     | 名前の取得と登録（RPC）                                                |
| `src/name-rules.ts`                | 名前の規則。ゲームへ配る                                               |
| `src/account.ts`                   | 退会（止まった退会の定期実行でのやり直しを含む）                       |
| `src/rpc.ts`                       | ゲームとの RPC の契約の型。ゲームへ配る                                |
| `src/session.ts`                   | `POST /api/id/session`（ID の発行と延長）                              |
| `src/transfer.ts`                  | 引き継ぎコードの発行と入力                                             |
| `src/recovery.ts`                  | 復旧コードの発行と入力（ポータル限定）                                 |
| `src/migration.ts`                 | 引き継ぎ用トークンの入力                                               |
| `src/redeem.ts`                    | 入力の API に共通の流れ                                                |
| `src/maintenance.ts`               | 期限切れの行を消す定期実行                                             |
| `src/id.ts`                        | Cookie からの ID の読み取りと、Cookie を設定する応答の組み立て         |
| `src/token.ts`                     | Cookie の JWT（ES256）の署名と検証。ゲームへ配る                       |
| `migrations/`                      | D1 のスキーマ                                                          |
| `public/`                          | ポータルの画面。トップ、アカウント画面、利用規約とプライバシーポリシー |
| `public/assets/`                   | 画面の JavaScript（`lib.js` / `portal.js` / `account.js`）と CSS       |
| `scripts/generate-signing-key.mjs` | 署名鍵（P-256）の生成                                                  |
| `test-vectors/id-token.json`       | `src/token.ts` の検証の結果を固定するテストベクター                    |

## ゲームから使う

ゲームの構成、ID 基盤とのつなぎ方、実装の注意は [`docs/GAME_GUIDE.md`](docs/GAME_GUIDE.md) にまとめてある。

この repo は、ゲームへ ID の契約を配るパッケージ `kan-game` を兼ねる。ゲームは tag を指して依存に書く。

```sh
npm install "kan-game@github:kan/game#semver:^1.0.0"
```

- `kan-game/token`（`src/token.ts`）: Cookie の検証
- `kan-game/rpc`（`src/rpc.ts`）: `ID` binding の型（`Service<IdRpc>`）と、ゲームが実装する `GameService`
- `kan-game/name-rules`（`src/name-rules.ts`）: 名前の規則。登録の前に画面とゲームの Worker で確かめるのに使う
- `kan-game/testing/fake-id-platform`（テスト用）: `IdRpc` の偽物。名前の規則と結果は本物と同じで、「別の ID が名前を持っている」「別のゲームで名前を設定済み」「退会の途中」の状態を作れる
- `kan-game/testing/test-id-cookie`（テスト用）: 鍵を作り、`ID_PUBLIC_KEYS` の値と、指定した ID で署名した Cookie を返す
- `kan-game/test-vectors/id-token.json`: `src/token.ts` の検証の結果を固定するテストベクター

`testing/` の偽物が本物と食い違わないことは `test/testing-kit.test.ts` で確かめている。版の出し方は AGENTS.md の「ゲームへ配るパッケージ」にある。

## ローカルの開発

```sh
npm install
npm run generate-key -- --dev-vars   # .dev.vars にローカル用の鍵を書く
npm run db:migrate:local             # ローカルの D1 にマイグレーションを当てる
npm run dev                          # cf dev --mode local。http://localhost:8787（ポータル）、/account（アカウント画面）
```

Worker の設定は `cloudflare.config.ts` にあり、[cf](https://developers.cloudflare.com/cf/) で起動とデプロイをする。cf は build と dev を wrangler に任せる（Wrangler bundler。build の設定は `wrangler.config.ts`）。ローカル用の設定（Worker `kan-game-local`）は `--mode local` で選ぶ。Cookie は `localhost` だけに付く。`--mode` を付けないと、cf はシェルの `CLOUDFLARE_ENV` を mode として読むので、ローカルの script は `--mode local` を明示している。

画面は `public/` の静的ファイルで、ビルドは要らない。編集して読み込み直せば反映される。
画面は `http://localhost:8787` で開く。`127.0.0.1` や別のポートで開くと、オリジンが `PORTAL_ORIGIN` と合わず、API が `origin_not_allowed` で断られる（変えるなら `.dev.vars` で `PORTAL_ORIGIN` を上書きする）。

別のポートで動かすゲームから ID の API を呼ぶときは、そのオリジン（例 `http://localhost:5173`）を `.dev.vars` の `ALLOWED_ORIGINS` に書く。

定期実行は、`cf dev` の起動中に `curl "http://localhost:8787/cdn-cgi/local/scheduled"` で起動できる。ローカルの D1 などの状態は `.cloudflare/state/` に置かれる（wrangler の頃の `.wrangler/state/` は読まれない）。

## テスト

```sh
npm test            # @cloudflare/vitest-plugin でローカルの D1 に対して実行
npm run typecheck   # Worker（tsconfig.json）と画面の JavaScript（tsconfig.public.json）
```

テスト用の鍵は実行のたびに `vitest.config.ts` が生成する。
`Env` などの型は `npm run cf-typegen`（`cf workers types`）が `.cloudflare/types/index.d.ts` に書く。生成物は repo に置かず、`npm run typecheck` が毎回作り直す。エディタで型を見るには、`npm install` の後に 1 度 `npm run cf-typegen` を実行する。

## 開発環境（dev.kan-game.app）へのデプロイ

2026-10-18 に初回のデプロイを済ませた（D1 `kan-game-dev`、Worker `kan-game-dev`、カスタムドメイン `dev.kan-game.app`）。普段は次の 2 つだけでよい。cf は wrangler と別にログインする（最初に `npx cf auth login`、確認は `npx cf auth whoami`）。

```sh
npm run db:migrate:dev   # マイグレーションを足したとき
npm run deploy:dev       # cf deploy --mode dev --no-provision
```

`cf d1 migrations apply` は D1 を名前ではなく ID で受け取り、`--local` を付けなければリモートへ当てる。ID は `cloudflare.config.ts` の `DB` にある。マイグレーションは作業ディレクトリの `./migrations` から読まれるので、npm の script（repo のルートで実行される）から当てる。

署名鍵を入れ替えるときは、秘密鍵を端末に出さないよう `--secrets-file` を使う。手順の全体は設計書「鍵の管理」にある。

```sh
npm run generate-key -- --secrets-file <一時ファイル>   # 公開鍵だけが表示される
# 表示された公開鍵を cloudflare.config.ts の dev の ID_PUBLIC_KEYS の配列に足す
npx cf deploy --mode dev --no-provision --secrets-file <一時ファイル>
rm <一時ファイル>
```
