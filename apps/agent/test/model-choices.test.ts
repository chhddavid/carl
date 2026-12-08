import { expect, it } from "vitest";
import { modelChoices } from "../src/model-choices.js";

it("offers hosted workspaces Claude on Bedrock, GPT and Gemini, never OpenRouter or free models", () => {
  const choices = modelChoices(true, () => true);
  const providers = new Set(choices.map(({ provider }) => provider));
  expect(providers.has("openrouter")).toBe(false);
  expect(choices).toEqual(
    expect.arrayContaining([
      { provider: "bedrock", id: "global.anthropic.claude-opus-5-5" },
      { provider: "bedrock", id: "global.anthropic.claude-sonnet-5-5" },
      { provider: "openai", id: "gpt-6.1-sol" },
      { provider: "google", id: "gemini-4-carbon" },
    ]),
  );
});

it("offers only providers that have a key", () => {
  const choices = modelChoices(true, (provider) => provider === "openai");
  expect(choices).toEqual([{ provider: "openai", id: "gpt-6.1-sol" }]);
});

it("keeps OpenRouter models for self-hosted workspaces with an OpenRouter key", () => {
  const choices = modelChoices(false, (provider) => provider === "openrouter");
  expect(choices.length).toBeGreaterThan(0);
  expect(choices.every(({ provider }) => provider === "openrouter")).toBe(true);
});
