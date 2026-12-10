import { defineWranglerConfig } from "wrangler/experimental-config";

// How wrangler builds the Worker for cf (the Wrangler bundler: there is no
// Vite here, kan/game#16). The Worker itself is in cloudflare.config.ts.
export default defineWranglerConfig({
  // The portal's pages (Workers Static Assets), in every mode.
  assetsDirectory: "./public",
});
