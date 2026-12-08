import { expect, it } from "vitest";
import { compactInput, searchDescription, searchWords, toolSearchText } from "./tool-search.js";

it("splits names on separators and camelCase into lowercase words", () => {
  expect(searchWords("listIssues")).toEqual(["list", "issues"]);
  expect(searchWords("get_HTTPStatus-code.v2/x")).toEqual([
    "get",
    "http",
    "status",
    "code",
    "v2",
    "x",
  ]);
  expect(searchWords('open" OR NEAR(issues*)')).toEqual(["open", "or", "near", "issues"]);
  expect(searchWords("a b c", 2)).toEqual(["a", "b"]);
  expect(searchWords("x".repeat(100))[0]).toHaveLength(64);
});

const schema = JSON.stringify({
  type: "object",
  properties: {
    teamId: { type: "string", description: "The team to list" },
    limit: { type: ["integer", "null"] },
    filter: true,
  },
  required: ["teamId"],
});

it("indexes the name, description and parameter words", () => {
  expect(
    toolSearchText({ name: "list_issues", description: "List issues", input_schema: schema }),
  ).toEqual({
    name: "list issues",
    description: "List issues",
    params: "team id The team to list limit  filter ",
  });
  expect(toolSearchText({ name: "x", description: "", input_schema: "" }).params).toBe("");
});

it("describes top-level inputs compactly and within its limit", () => {
  expect(compactInput(schema)).toBe("teamId: string (required); limit: integer|null; filter: any");
  expect(compactInput('{"type":"object"}')).toBe("no arguments");
  expect(compactInput("not json")).toBe("no arguments");
  const wide = JSON.stringify({
    type: "object",
    properties: Object.fromEntries(
      Array.from({ length: 100 }, (_, index) => [`field${String(index)}`, { type: "string" }]),
    ),
  });
  const input = compactInput(wide);
  expect(new TextEncoder().encode(input).byteLength).toBeLessThanOrEqual(600);
  expect(input.endsWith("; …")).toBe(true);
});

it("keeps descriptions to one line of at most 200 characters", () => {
  expect(searchDescription("  Lists\n\nissues  ")).toBe("Lists issues");
  expect(searchDescription("x".repeat(300))).toHaveLength(200);
});
