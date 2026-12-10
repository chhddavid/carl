import { describe, expect, it } from "vitest";
import { decideToolPolicy } from "../tool-policy.js";
import {
  couldSelectMcpConnection,
  findMcpPreset,
  mcpPreset,
  mcpPresets,
  selectConnections,
} from "./presets.js";

describe("MCP presets", () => {
  it.each(mcpPreset.options)(
    "%s points at a vendor HTTPS endpoint with a curated read list",
    (preset) => {
      const { url, auth, key, docs, readOnly } = mcpPresets[preset];
      expect(new URL(url).protocol).toBe("https:");
      expect(new URL(docs).protocol).toBe("https:");
      expect(readOnly.size).toBeGreaterThan(0);
      // Bearer presets explain which key to paste; OAuth presets never show a key form.
      expect(key !== undefined).toBe(auth === "bearer");
    },
  );

  it("declares each vendor's auth and endpoint", () => {
    const summary = Object.fromEntries(
      mcpPreset.options.map((preset) => [
        preset,
        [mcpPresets[preset].auth, mcpPresets[preset].url],
      ]),
    );
    expect(summary).toEqual({
      linear: ["oauth", "https://mcp.linear.app/mcp"],
      tavily: ["bearer", "https://mcp.tavily.com/mcp/"],
      github: ["bearer", "https://api.githubcopilot.com/mcp/readonly"],
      notion: ["oauth", "https://mcp.notion.com/mcp"],
      stripe: ["bearer", "https://mcp.stripe.com"],
      atlassian: ["oauth", "https://mcp.atlassian.com/v2/mcp"],
      sentry: ["oauth", "https://mcp.sentry.dev/mcp"],
      posthog: ["oauth", "https://mcp.posthog.com/mcp"],
      granola: ["oauth", "https://mcp.granola.ai/mcp"],
      intercom: ["oauth", "https://mcp.intercom.com/mcp"],
    });
  });

  it("finds presets by key or alias, ignoring case", () => {
    expect(findMcpPreset("Notion")).toBe("notion");
    expect(findMcpPreset("JIRA")).toBe("atlassian");
    expect(findMcpPreset("confluence")).toBe("atlassian");
    expect(findMcpPreset("hubspot")).toBeUndefined();
  });

  it("selects a preset connection when a request names the product it covers", () => {
    const connections = [
      { name: "Atlassian", preset: "atlassian" },
      { name: "GitHub", preset: "github" },
    ] as const;
    expect(couldSelectMcpConnection("what's blocking the Jira release?")).toBe(true);
    expect(selectConnections("summarize the Confluence runbook", connections)).toEqual([
      connections[0],
    ]);
    expect(selectConnections("open pull requests on GitHub", connections)).toEqual([
      connections[1],
    ]);
    expect(selectConnections("jiraffe notes", connections)).toEqual([]);
    expect(couldSelectMcpConnection("what did we agree in Granola yesterday?")).toBe(true);
    expect(couldSelectMcpConnection("top Sentry errors since the release")).toBe(true);
  });
});

describe("preset tool policy defaults", () => {
  const tool = { destructiveHint: false, usableSchema: true, access: null } as const;
  const clean = { readUntrusted: false };

  it.each([
    ["github", "search_issues", "auto"],
    ["github", "pull_request_read", "auto"],
    ["github", "create_pull_request", "ask"],
    ["notion", "notion-fetch", "auto"],
    ["notion", "notion-update-page", "ask"],
    ["stripe", "stripe_api_read", "auto"],
    ["stripe", "stripe_api_write", "ask"],
    ["stripe", "send_money", "ask"],
    ["atlassian", "searchJiraIssuesUsingJql", "auto"],
    ["atlassian", "executeRead", "auto"],
    ["atlassian", "executeWrite", "ask"],
    ["atlassian", "createJiraIssue", "ask"],
    ["sentry", "get_issue_details", "auto"],
    ["sentry", "search_issues", "auto"],
    ["sentry", "update_issue", "ask"],
    ["sentry", "analyze_issue_with_seer", "ask"],
    ["posthog", "query-trends", "auto"],
    ["posthog", "execute-sql", "auto"],
    ["posthog", "persons-list", "ask"],
    ["posthog", "feature-flag-update", "ask"],
    ["granola", "get_meeting_transcript", "auto"],
    ["granola", "share_meeting", "ask"],
    ["granola", "sign_out", "ask"],
    ["intercom", "search_conversations", "auto"],
    ["intercom", "add_internal_note", "ask"],
    ["intercom", "update_conversation", "ask"],
  ] as const)("%s %s is %s", (preset, name, expected) => {
    expect(decideToolPolicy({ ...tool, name }, { preset }, clean)).toBe(expected);
  });

  it("asks for a curated read when the server marks it destructive", () => {
    const destructive = { ...tool, name: "stripe_api_read", destructiveHint: true };
    expect(decideToolPolicy(destructive, { preset: "stripe" }, clean)).toBe("ask");
  });
});
