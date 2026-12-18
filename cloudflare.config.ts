import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// The Worker for each mode (`--mode`). `--mode local` (npm run dev and
// db:migrate:local), no mode and Vitest's mode "test" are the local Worker
// kan-game-local. `--mode dev` is dev.kan-game.app and `--mode production` is
// kan-game.app (docs/DEPLOY_PROD.md). Any other mode throws, so a mistyped
// mode cannot deploy the local Worker. Without --mode, cf 1.0.0 takes the
// mode from CLOUDFLARE_ENV (but Vitest stays in "test"), despite its
// documentation saying it does not (kan/game#23): the local scripts pass
// `--mode local` so that a CLOUDFLARE_ENV left in the shell cannot move them.
//
// Unlike wrangler's env, a mode inherits nothing: each mode returns the whole
// Worker, built from `shared`, `commonEnv` and, for dev and production,
// `deployed`.

/**
 * A var typed as `string`, not as its literal: the tests replace vars with
 * other values (what `wrangler types --strict-vars=false` did).
 */
const text = (value: string) => bindings.text<string>(value);

/** Rate limits for the redeem and issue APIs, per mode namespace. */
function rateLimiters(issueNamespace: string, redeemNamespace: string) {
  return {
    ISSUE_RATE_LIMITER: bindings.rateLimit({
      namespace: issueNamespace,
      simple: { limit: 10, period: 60 },
    }),
    // Shared by the redeem APIs; each keys its count as `<api>:<ip>`.
    REDEEM_RATE_LIMITER: bindings.rateLimit({
      namespace: redeemNamespace,
      simple: { limit: 5, period: 60 },
    }),
  };
}

/**
 * The games' bindings and the GAMES var listing them, from
 * `{ GAME_<NAME>: "<the game's Worker>" }` in calling order. Each binding goes
 * to the Worker's GameService entrypoint, which provides deleteAccount(id).
 * Deleting an ID calls deleteAccount(id) on each listed binding in order; a
 * listed binding that is missing fails the deletion
 * (docs/ID_DESIGN.md「退会」).
 */
function games<const G extends Record<`GAME_${string}`, string>>(workers: G) {
  const services = Object.fromEntries(
    Object.entries(workers).map(([binding, worker]) => [
      binding,
      bindings.worker({ worker, exportName: "GameService" }),
    ]),
  ) as { [K in keyof G]: ReturnType<typeof bindings.worker> };
  return { GAMES: text(Object.keys(workers).join(",")), ...services };
}

const shared = {
  compatibilityDate: "2026-10-01",
  entrypoint,
  // The portal's pages (wrangler.config.ts names the directory). Only /api/*
  // reaches the Worker.
  assets: {
    runWorkerFirst: ["/api/*"],
    htmlHandling: "drop-trailing-slash" as const,
    notFoundHandling: "404-page" as const,
  },
  // Daily (UTC): cleans up expired transfer codes and migration tokens, and
  // retries deletions a game outage interrupted.
  triggers: [triggers.scheduled({ schedule: "0 18 * * *" })],
  observability: { enabled: true },
};

const commonEnv = {
  ID_SIGNING_KEY: bindings.secret(),
};

/** dev.kan-game.app and kan-game.app: a host of kan-game.app with its games. */
function deployed<const G extends Record<`GAME_${string}`, string>>(options: {
  name: string;
  host: string;
  cookieName: string;
  /** The games' origins (comma separated). The portal is always allowed. */
  allowedOrigins: string;
  /**
   * JSON array of public JWKs, each with kid. To rotate, follow
   * docs/ID_DESIGN.md「鍵の管理」.
   */
  publicKeys: string;
  db: { name: string; id: string };
  rateLimitNamespaces: [issue: string, redeem: string];
  /** `GAME_<NAME>` to the game's Worker, in calling order. */
  games: G;
}) {
  return {
    worker: {
      ...shared,
      name: options.name,
      domains: [options.host],
      env: {
        ...commonEnv,
        COOKIE_NAME: text(options.cookieName),
        COOKIE_DOMAIN: text("kan-game.app"),
        ISSUER: text(options.host),
        ALLOWED_ORIGINS: text(options.allowedOrigins),
        PORTAL_ORIGIN: text(`https://${options.host}`),
        ID_PUBLIC_KEYS: text(options.publicKeys),
        DB: bindings.d1(options.db),
        ...rateLimiters(...options.rateLimitNamespaces),
        ...games(options.games),
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  switch (mode) {
    case "local":
    case undefined:
    case "test":
      return {
        worker: {
          ...shared,
          name: "kan-game-local",
          env: {
            ...commonEnv,
            // Whether browsers accept a `__Secure-` cookie on
            // http://localhost is still to be checked in R1
            // (docs/ID_DESIGN.md「ローカルの開発」).
            COOKIE_NAME: text("__Secure-kgdev_id"),
            // Empty: the cookie is host-only (localhost).
            COOKIE_DOMAIN: text(""),
            ISSUER: text("localhost"),
            // The games' origins (comma separated). The portal is always
            // allowed. To call the ID APIs from a game served locally on
            // another port, add its origin in .dev.vars or pass
            // `cf dev -- --var ALLOWED_ORIGINS:<origins>`.
            ALLOWED_ORIGINS: text(""),
            // The only origin allowed to call the recovery code and deletion
            // APIs.
            PORTAL_ORIGIN: text("http://localhost:8787"),
            // No games locally: replace with games({ GAME_<NAME>: ... })
            // only to try account deletion with a game.
            GAMES: text(""),
            // Overridden by .dev.vars (`npm run generate-key -- --dev-vars`).
            ID_PUBLIC_KEYS: text("[]"),
            // cf takes a D1 database by ID only, so the local one has a
            // made-up ID: `cf d1 migrations apply <ID> --local` and `cf dev`
            // both find their local database under it. package.json's
            // db:migrate:local repeats it.
            DB: bindings.d1({
              name: "kan-game-local",
              id: "00000000-0000-4000-8000-000000000000",
            }),
            ...rateLimiters("1001", "1002"),
          },
        },
      };
    case "dev":
      return deployed({
        name: "kan-game-dev",
        host: "dev.kan-game.app",
        cookieName: "__Secure-kgdev_id",
        allowedOrigins:
          "https://tako-dev.kan-game.app,https://vegtab-dev.kan-game.app,https://nyoro-dev.kan-game.app,https://calc-dev.kan-game.app",
        publicKeys:
          '[{"kid":"2026-10-18-2515ed","kty":"EC","crv":"P-256","x":"0KpEL8A2l9DupwZ2uVJVr_ZGy-sRbGJcJg-2Wwi8McU","y":"yMVIO135BT3klr-T0Xtr4cRkdkAvfkwxAMaTzoH5EC4"}]',
        db: {
          name: "kan-game-dev",
          id: "bcfe7af2-d732-45bd-a2ac-00c19dd36bc8",
        },
        rateLimitNamespaces: ["1101", "1102"],
        // The games' development Workers: TAKO-SEN (tako-dev.kan-game.app),
        // vegtab (vegtab-dev.kan-game.app), NYORO-RIN
        // (nyoro-dev.kan-game.app) and calc ball (calc-dev.kan-game.app).
        games: {
          GAME_TAKO: "tako-dev",
          GAME_VEGTAB: "vegtab-dev",
          GAME_NYORO: "nyoro-dev",
          GAME_CALC: "calc-dev",
        },
      });
    case "production":
      return deployed({
        name: "kan-game",
        host: "kan-game.app",
        cookieName: "__Secure-kg_id",
        allowedOrigins:
          "https://tako.kan-game.app,https://vegtab.kan-game.app,https://nyoro.kan-game.app",
        publicKeys:
          '[{"kid":"2026-10-18-ccfc63","kty":"EC","crv":"P-256","x":"ddT7jKLdotzN141EdW32MjeKrySOCqm_OGKRbA27NBY","y":"UR7l_tKX9mUzRzJElH_IFWQ36a0PggvU803FVXI_yqk"}]',
        db: {
          name: "kan-game-prod",
          id: "9c10d958-7e52-4632-aa17-b77bd0359554",
        },
        rateLimitNamespaces: ["1201", "1202"],
        // The games' production Workers: TAKO-SEN (tako.kan-game.app),
        // vegtab (vegtab.kan-game.app) and NYORO-RIN (nyoro.kan-game.app).
        games: {
          GAME_TAKO: "tako",
          GAME_VEGTAB: "vegtab-api-production",
          GAME_NYORO: "nyoro",
        },
      });
    default:
      throw new Error(
        `Unknown mode "${mode}": use --mode dev or --mode production, or no --mode for the local Worker.`,
      );
  }
});
