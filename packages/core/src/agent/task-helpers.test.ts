import { APICallError } from "ai";
import { expect, it } from "vitest";
import { upstreamFields } from "./task-helpers.js";

function callError(url: string) {
  return new APICallError({
    message: "Unauthorized",
    url,
    requestBodyValues: { input: "secret prompt" },
    statusCode: 401,
    responseBody: "secret prompt echoed",
  });
}

it("logs which host answered a failed model call without its path, query or body", () => {
  const fields = upstreamFields(
    callError("https://fixture-resource.openai.azure.com/openai/v1/responses?api-version=x"),
  );
  expect(fields).toEqual({
    status: 401,
    retryable: false,
    host: "fixture-resource.openai.azure.com",
  });
  expect(JSON.stringify(fields)).not.toContain("secret");
  expect(upstreamFields(callError("not a url"))).toMatchObject({ host: null });
  expect(upstreamFields(new TypeError("boom"))).toEqual({ error: "TypeError" });
});
