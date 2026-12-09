import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // Keep fonts on the same origin as the page so the CSP allows them.
    assetsInlineLimit: (filePath) => (/\.woff2?$/.test(filePath) ? false : undefined),
  },
  plugins: [
    cloudflare({
      // scripts/deploy-hosted.mjs builds with the generated hosted config.
      configPath: process.env.CARL_WRANGLER_CONFIG ?? "wrangler.jsonc",
      viteEnvironment: { name: "ssr" },
      persistState: { path: "../../.wrangler/state" },
    }),
    reactRouter(),
  ],
});
