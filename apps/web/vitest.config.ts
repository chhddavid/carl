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
          BETTER_AUTH_SECRET: "fixture-auth-secret-".repeat(3),
          BETTER_AUTH_URL: "https://example.test",
          SLACK_CLIENT_ID: "fixture-client",
          SLACK_CLIENT_SECRET: "fixture-slack-secret",
          SLACK_TOKEN_ENCRYPTION_KEY: btoa("x".repeat(32)),
          STRIPE_SECRET_KEY: "sk_test_fixture",
          STRIPE_WEBHOOK_SECRET: "whsec_fixture",
          STRIPE_PLAN_PRICE_ID: "price_fixture_plan",
          STRIPE_PLAN_PORTAL_CONFIG_ID: "bpc_fixture_cancel_only",
          CARL_FEE_BPS: "1000",
          EDGE_SHARED_SECRET: "edge-secret-fixture",
          GITHUB_APP_ID: "123",
          GITHUB_APP_SLUG: "carl-fixture",
          GITHUB_APP_PRIVATE_KEY:
            "-----BEGIN PRIVATE KEY-----\nZml4dHVyZQ==\n-----END PRIVATE KEY-----",
          GITHUB_CLIENT_ID: "fixture-github-client",
          GITHUB_CLIENT_SECRET: "fixture-github-secret",
          TEST_MIGRATIONS: await readD1Migrations("../../packages/db/migrations"),
        },
      },
    })),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
});
