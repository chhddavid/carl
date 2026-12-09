import { createWebApp } from "./app.js";
import { autoTopUpSweep, planWebhook, stripeWebhook, webServices } from "./services.js";

export function wireWeb(fallback: Parameters<typeof createWebApp>[0]["fallback"]) {
  const app = createWebApp({
    services: webServices,
    webhook: stripeWebhook,
    planWebhook,
    now: Date.now,
    fallback,
  });
  return {
    fetch: app.fetch,
    // Every minute: auto top-up charges organizations whose balance fell below their threshold.
    scheduled(
      _controller: ScheduledController,
      env: { DB: D1Database },
      context: ExecutionContext,
    ) {
      context.waitUntil(autoTopUpSweep(env, Date.now));
    },
  } satisfies ExportedHandler<{ DB: D1Database }>;
}
