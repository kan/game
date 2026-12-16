import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_PREVIOUS_SIGNING_KEY: string;
      TEST_UNKNOWN_SIGNING_KEY: string;
      TEST_MIGRATIONS: D1Migration[];
      /** public/index.html, for test/games.test.ts. */
      TEST_PORTAL_INDEX: string;
      /** public/assets/games/<id>.svg by id, for test/games.test.ts. */
      TEST_PORTAL_ICONS: Record<string, string>;
    }
  }
}
