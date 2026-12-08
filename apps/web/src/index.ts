import { createWebApp } from "./app.js";
import { stripeWebhook, webServices } from "./services.js";

export function wireWeb(fallback: Parameters<typeof createWebApp>[0]["fallback"]) {
  return createWebApp({ services: webServices, webhook: stripeWebhook, now: Date.now, fallback });
}
