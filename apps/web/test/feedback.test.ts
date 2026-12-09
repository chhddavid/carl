import { afterEach, expect, it, vi } from "vitest";
import { proxyFeedback } from "../src/feedback.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

const origin = "https://feedback.example.test";
const request = (path: string, init?: RequestInit) =>
  new Request(`https://hirecarl.com/_fb${path}`, init);

it("proxies public widget routes without sending app credentials", async () => {
  const fetch = vi.fn().mockResolvedValue(
    new Response("widget", {
      headers: { "Set-Cookie": "collector=1", "Access-Control-Allow-Origin": "*" },
    }),
  );
  vi.stubGlobal("fetch", fetch);

  const response = await proxyFeedback(
    request("/w.js?v=1", {
      headers: {
        Cookie: "app=1",
        Authorization: "Bearer app",
        "X-Edge-Secret": "secret",
        "X-Fb-Ip": "spoof",
      },
    }),
    origin,
    "192.0.2.1",
  );
  expect(fetch).toHaveBeenCalledWith(
    new URL("/w.js?v=1", origin),
    expect.objectContaining({ method: "GET", headers: new Headers({ "X-Fb-Ip": "192.0.2.1" }) }),
  );
  expect(await response.text()).toBe("widget");
  expect(response.headers.has("Set-Cookie")).toBe(false);
  expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
});

it("rejects private paths and unsupported methods before contacting the collector", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await proxyFeedback(request("/api/admin"), origin, null)).status).toBe(404);
  expect((await proxyFeedback(request("/w.js", { method: "POST" }), origin, null)).status).toBe(
    405,
  );
  expect((await proxyFeedback(request("/w.js"), undefined, null)).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps script failures quiet and never reports a failed write as submitted", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
  expect((await proxyFeedback(request("/w.js"), origin, null)).headers.get("Cache-Control")).toBe(
    "no-store",
  );
  expect((await proxyFeedback(request("/api/config"), origin, null)).status).toBe(204);
  expect((await proxyFeedback(request("/api/f", { method: "POST" }), origin, null)).status).toBe(
    503,
  );
});
