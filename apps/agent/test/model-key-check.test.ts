import { expect, it, vi } from "vitest";
import { checkModelKey } from "../src/model-key-check.js";

const answer = (status: number) =>
  vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status }));

it.each([
  ["anthropic", "https://api.anthropic.com/v1/models?limit=1", "x-api-key", "k"],
  ["openai", "https://api.openai.com/v1/models", "authorization", "Bearer k"],
  [
    "google",
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
    "x-goog-api-key",
    "k",
  ],
  ["openrouter", "https://openrouter.ai/api/v1/key", "authorization", "Bearer k"],
] as const)("checks a %s key with a free read-only call", async (provider, url, header, value) => {
  const fetcher = answer(200);
  expect(await checkModelKey(provider, "k", fetcher)).toBe("ok");
  const [request] = fetcher.mock.calls[0] ?? [];
  expect(request).toBeInstanceOf(Request);
  if (!(request instanceof Request)) return;
  expect(request.method).toBe("GET");
  expect(request.url).toBe(url);
  expect(request.headers.get(header)).toBe(value);
});

it("reads 401 and 403 as a refused key, and Google's 400 too", async () => {
  expect(await checkModelKey("anthropic", "k", answer(401))).toBe("rejected");
  expect(await checkModelKey("openrouter", "k", answer(403))).toBe("rejected");
  expect(await checkModelKey("google", "k", answer(400))).toBe("rejected");
  expect(await checkModelKey("openai", "k", answer(400))).toBe("unchecked");
});

it("saves the key unchecked when the provider is down, slow or rate limited", async () => {
  expect(await checkModelKey("openai", "k", answer(500))).toBe("unchecked");
  expect(await checkModelKey("openai", "k", answer(429))).toBe("unchecked");
  const offline = vi
    .fn<typeof fetch>()
    .mockRejectedValue(new DOMException("timed out", "TimeoutError"));
  expect(await checkModelKey("anthropic", "k", offline)).toBe("unchecked");
});
