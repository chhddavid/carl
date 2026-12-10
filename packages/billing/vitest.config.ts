import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      miniflare: {
        compatibilityDate: "2026-08-15",
        compatibilityFlags: ["nodejs_compat"],
        d1Databases: ["DB"],
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("../db/migrations"),
          // Only for the Stripe test-mode end-to-end test, which is skipped without a test key.
          STRIPE_E2E_KEY: process.env.STRIPE_E2E_KEY ?? "",
          STRIPE_E2E_PRICE_ID: process.env.STRIPE_E2E_PRICE_ID ?? "",
          STRIPE_E2E_CREDITS_KEY: process.env.STRIPE_E2E_CREDITS_KEY ?? "",
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
    coverage: {
      enabled: true,
      provider: "istanbul",
      include: ["src/**/*.ts"],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
