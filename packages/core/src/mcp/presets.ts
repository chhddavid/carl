import { z } from "zod";

export const mcpPreset = z.enum(["linear", "tavily"]);
export type McpPreset = z.output<typeof mcpPreset>;

interface McpPresetDefinition {
  readonly name: string;
  readonly url: string;
  readonly auth: "oauth" | "bearer";
  readonly readOnly: ReadonlySet<string>;
  /** What the read-only tools let Carl do, for the connected message. */
  readonly capabilities: string;
}

export const mcpPresets: Record<McpPreset, McpPresetDefinition> = {
  linear: {
    name: "Linear",
    url: "https://mcp.linear.app/mcp",
    auth: "oauth",
    capabilities: "look up issues, projects, cycles, documents and comments",
    readOnly: new Set([
      // Verified against the live Linear server's tool list on 2026-12-05.
      "whoami",
      "get_workspace",
      "list_issues",
      "get_issue",
      "list_comments",
      "list_projects",
      "get_project",
      "list_teams",
      "get_team",
      "list_users",
      "get_user",
      "list_cycles",
      "list_documents",
      "get_document",
      "list_issue_statuses",
      "get_issue_status",
      "list_issue_labels",
      "list_project_labels",
      "search_documentation",
      "list_milestones",
      "get_milestone",
      "get_status_updates",
    ]),
  },
  tavily: {
    name: "Tavily",
    url: "https://mcp.tavily.com/mcp/",
    auth: "bearer",
    capabilities: "search the web and read pages, citing its sources",
    readOnly: new Set(
      ["search", "extract", "crawl", "map"].flatMap((tool) => [`tavily_${tool}`, `tavily-${tool}`]),
    ),
  },
};

const usePrefix = "(?<![\\p{L}\\p{N}_-])use\\s+";
const explicitUse = new RegExp(usePrefix + "\\S", "iu");

function mentionsAlias(text: string, alias: string, explicit: boolean) {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = explicit ? usePrefix : "(?<![\\p{L}\\p{N}_])";
  const end = explicit ? "(?![\\p{L}\\p{N}_-])" : "(?![\\p{L}\\p{N}_])";
  return new RegExp(start + escaped + end, "iu").test(text);
}

export function couldSelectMcpConnection(text: string) {
  return (
    explicitUse.test(text) || mcpPreset.options.some((preset) => mentionsAlias(text, preset, false))
  );
}

export function selectConnections<
  T extends { readonly name: string; readonly preset: McpPreset | null },
>(text: string, connections: readonly T[]): T[] {
  return connections.filter(({ name, preset }) =>
    preset ? mentionsAlias(text, preset, false) : mentionsAlias(text, name, true),
  );
}
