import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";
import { guidesPlugin } from "./build/guides/plugin.js";

export default defineConfig({
  build: {
    // Keep fonts on the same origin as the page so the CSP allows them. Guide figures and share
    // cards stay files too: share cards need a URL, and figures load lazily.
    assetsInlineLimit: (filePath) =>
      /\.woff2?$/.test(filePath) || filePath.includes("/content/guides/") ? false : undefined,
  },
  plugins: [
    cloudflare({
      // scripts/deploy-hosted.mjs builds with the generated hosted config.
      configPath: process.env.CARL_WRANGLER_CONFIG ?? "wrangler.jsonc",
      viteEnvironment: { name: "ssr" },
      persistState: { path: "../../.wrangler/state" },
    }),
    reactRouter(),
    guidesPlugin(),
  ],
});
