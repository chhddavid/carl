import type { KeyProvider } from "@carl/slack";

/**
 * `rejected`: the provider refused the key. `unchecked`: the provider could not be asked in time,
 * so the key is saved and the first task shows whether it works.
 */
export type KeyCheck = "ok" | "rejected" | "unchecked";

/** Slack waits three seconds for a modal's answer, so the check gets well under that. */
const checkTimeoutMs = 1_800;

/** Free calls that only list models or read the key, so a check never costs the workspace. */
function checkRequest(provider: KeyProvider, key: string): Request {
  switch (provider) {
    case "anthropic":
      return new Request("https://api.anthropic.com/v1/models?limit=1", {
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
      });
    case "openai":
      return new Request("https://api.openai.com/v1/models", {
        headers: { authorization: `Bearer ${key}` },
      });
    case "google":
      return new Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
        headers: { "x-goog-api-key": key },
      });
    case "openrouter":
      // The models list needs no key, so this reads the key's own record instead.
      return new Request("https://openrouter.ai/api/v1/key", {
        headers: { authorization: `Bearer ${key}` },
      });
  }
}

/** Google answers a bad key with 400; the others with 401 or 403. */
const refused = new Set([400, 401, 403]);

/** Asks the provider whether the key works. Never logs or returns any part of the key. */
export async function checkModelKey(
  provider: KeyProvider,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<KeyCheck> {
  try {
    const response = await fetcher(checkRequest(provider, key), {
      signal: AbortSignal.timeout(checkTimeoutMs),
    });
    await response.body?.cancel();
    if (response.ok) return "ok";
    if (refused.has(response.status) && (provider === "google" || response.status !== 400)) {
      return "rejected";
    }
    return "unchecked";
  } catch {
    return "unchecked";
  }
}
