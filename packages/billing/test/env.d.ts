import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      TEST_MIGRATIONS: D1Migration[];
      STRIPE_E2E_KEY: string;
      STRIPE_E2E_PRICE_ID: string;
      STRIPE_E2E_CREDITS_KEY: string;
    }
  }
}
