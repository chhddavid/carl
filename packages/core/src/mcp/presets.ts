import { z } from "zod";

export const mcpPreset = z.enum([
  "linear",
  "tavily",
  "github",
  "notion",
  "stripe",
  "atlassian",
  "sentry",
  "posthog",
  "granola",
  "intercom",
]);
export type McpPreset = z.output<typeof mcpPreset>;

interface McpPresetDefinition {
  readonly name: string;
  readonly url: string;
  /** OAuth relies on the vendor's dynamic client registration or client metadata documents. */
  readonly auth: "oauth" | "bearer";
  /**
   * Tools that run without approval (ADR 0028). Only tools the vendor documents as reads,
   * checked against its published tool list. Every other tool asks first.
   */
  readonly readOnly: ReadonlySet<string>;
  /** What the read-only tools let Carl do, for the connected message. */
  readonly capabilities: string;
  /** Other words that name the preset in requests and in `connect`. */
  readonly aliases?: readonly string[];
  /** Bearer presets: the key form's label and where to create the key. */
  readonly key?: { readonly label: string; readonly help: string };
  /** The vendor's MCP documentation. */
  readonly docs: string;
}

export const mcpPresets: Record<McpPreset, McpPresetDefinition> = {
  linear: {
    name: "Linear",
    url: "https://mcp.linear.app/mcp",
    auth: "oauth",
    docs: "https://linear.app/docs/mcp",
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
    docs: "https://docs.tavily.com/documentation/mcp",
    key: { label: "Tavily API key", help: "Copy an API key from app.tavily.com." },
    capabilities: "search the web and read pages, citing its sources",
    readOnly: new Set(
      ["search", "extract", "crawl", "map"].flatMap((tool) => [`tavily_${tool}`, `tavily-${tool}`]),
    ),
  },
  github: {
    name: "GitHub",
    // The read-only endpoint offers only read tools, whatever the token allows. GitHub's OAuth
    // needs an app registered for each MCP host (no dynamic registration), so the preset takes a
    // personal access token as a bearer key. Source: docs (below) and docs/host-integration.md.
    url: "https://api.githubcopilot.com/mcp/readonly",
    auth: "bearer",
    docs: "https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md",
    key: {
      label: "GitHub personal access token",
      help: "Create a token with read access to the repositories Carl may read, at github.com/settings/tokens.",
    },
    capabilities: "look up repositories, files, commits, issues and pull requests",
    // Read tools of the default toolsets (context, repos, issues, pull_requests, users), from
    // https://github.com/github/github-mcp-server#tools on 2026-12-08.
    readOnly: new Set([
      "get_me",
      "get_teams",
      "get_team_members",
      "search_repositories",
      "get_file_contents",
      "search_code",
      "list_branches",
      "list_commits",
      "get_commit",
      "search_commits",
      "list_tags",
      "get_tag",
      "list_releases",
      "get_latest_release",
      "get_release_by_tag",
      "list_issues",
      "search_issues",
      "issue_read",
      "list_issue_types",
      "list_pull_requests",
      "search_pull_requests",
      "pull_request_read",
      "search_users",
    ]),
  },
  notion: {
    name: "Notion",
    // OAuth with dynamic registration or a client metadata document:
    // https://developers.notion.com/guides/mcp/build-mcp-client
    url: "https://mcp.notion.com/mcp",
    auth: "oauth",
    docs: "https://developers.notion.com/guides/mcp/get-started-with-mcp",
    capabilities: "search and read pages, databases and workspace members",
    // Notion's "search and read" tools that return content, from
    // https://developers.notion.com/guides/mcp/tools-search-reference on 2026-12-08.
    readOnly: new Set([
      "notion-search",
      "notion-fetch",
      "notion-get-self",
      "notion-get-users",
      "notion-get-teams",
    ]),
  },
  stripe: {
    name: "Stripe",
    // Stripe also offers OAuth, but its sessions end after 14 days. A restricted key tagged for
    // agent access suits a shared bot, can be limited to reads, and falls under Stripe's
    // approval rules: https://docs.stripe.com/keys#api-keys-for-autonomous-agents
    url: "https://mcp.stripe.com",
    auth: "bearer",
    docs: "https://docs.stripe.com/mcp",
    key: {
      label: "Stripe agent API key",
      help: "Create a restricted key for agent access with read permissions only, at dashboard.stripe.com/apikeys.",
    },
    capabilities: "look up customers, payments, subscriptions and invoices, and search Stripe docs",
    // From https://docs.stripe.com/mcp#tools on 2026-12-08: searches, details, and
    // `stripe_api_read`, which calls only GET methods. `stripe_api_write` and Treasury tools ask.
    readOnly: new Set([
      "stripe_api_search",
      "stripe_api_details",
      "stripe_api_read",
      "get_stripe_account_info",
      "search_stripe_documentation",
    ]),
  },
  atlassian: {
    name: "Atlassian",
    // Rovo MCP server v2. OAuth 2.1 with dynamic registration; an organization admin must first
    // allow Carl's domain: https://developer.atlassian.com/cloud/rovo-mcp/
    url: "https://mcp.atlassian.com/v2/mcp",
    auth: "oauth",
    docs: "https://support.atlassian.com/security-and-access-policies/docs/control-atlassian-rovo-mcp-server-settings/",
    aliases: ["jira", "confluence"],
    capabilities: "search and read Jira issues and Confluence pages",
    // Primary tools in Atlassian's read and search groups, from
    // https://developer.atlassian.com/cloud/rovo-mcp/guides/supported-tools/ on 2026-12-08.
    // `executeRead` runs only tools Atlassian classes as reads; `executeWrite` and
    // `executeDestructive` ask.
    readOnly: new Set([
      "atlassianUserInfo",
      "getAccessibleAtlassianResources",
      "searchJiraIssuesUsingJql",
      "getJiraIssue",
      "listJiraIssueComments",
      "searchConfluence",
      "getConfluenceContent",
      "discover",
      "executeRead",
    ]),
  },
  sentry: {
    name: "Sentry",
    // OAuth with dynamic registration or a client metadata document. Carl checked the server's
    // OAuth metadata on 2026-12-09.
    url: "https://mcp.sentry.dev/mcp",
    auth: "oauth",
    docs: "https://docs.sentry.io/product/sentry-mcp/",
    capabilities: "look up issues, errors, stack traces, traces, releases and Sentry docs",
    // Tools annotated readOnlyHint in getsentry/sentry-mcp packages/mcp-core/src/tools/catalog
    // on 2026-12-09, limited to the ones issue triage needs. Writes and Seer analysis ask.
    readOnly: new Set([
      "whoami",
      "find_organizations",
      "find_teams",
      "find_projects",
      "find_releases",
      "get_release_details",
      "search_issues",
      "search_issue_events",
      "get_issue_details",
      "get_issue_activity",
      "get_issue_breadcrumbs",
      "get_issue_tag_values",
      "get_event_stacktrace",
      "find_related_issues",
      "search_events",
      "search_errors",
      "get_trace_details",
      "search_docs",
      "get_doc",
    ]),
  },
  posthog: {
    name: "PostHog",
    // OAuth with dynamic registration or a client metadata document, checked on 2026-12-09.
    // EU Cloud projects sign in through the same server.
    url: "https://mcp.posthog.com/mcp",
    auth: "oauth",
    docs: "https://posthog.com/docs/model-context-protocol",
    capabilities: "query product analytics, insights, dashboards, feature flags and experiments",
    // Tools annotated readOnlyHint in PostHog/posthog services/mcp/schema on 2026-12-09, limited
    // to product analytics. The server has over 1,300 tools; every other one asks.
    readOnly: new Set([
      "organizations-get",
      "projects-get",
      "read-data-schema",
      "event-definition-get",
      "execute-sql",
      "insights-list",
      "insight-get",
      "insight-query",
      "dashboards-get-all",
      "dashboard-get",
      "query-trends",
      "query-funnel",
      "query-retention",
      "query-web-overview",
      "query-web-stats",
      "feature-flag-get-all",
      "feature-flag-get-definition",
      "experiment-list",
      "experiment-get",
      "experiment-results-get",
      "query-error-tracking-issues-list",
      "query-error-tracking-issue",
      "surveys-get-all",
      "survey-stats",
      "docs-search",
    ]),
  },
  granola: {
    name: "Granola",
    // OAuth with dynamic registration or a client metadata document, checked on 2026-12-09.
    // Carl reads the notes the approving member can see in Granola.
    url: "https://mcp.granola.ai/mcp",
    auth: "oauth",
    docs: "https://docs.granola.ai/help-center/sharing/integrations/mcp",
    capabilities: "search and read meeting notes, summaries and transcripts",
    // Granola's "Read-only" tools from the docs above on 2026-12-09. Transcript tools need a
    // paid Granola plan.
    readOnly: new Set([
      "search_meetings",
      "search_transcripts",
      "get_meetings",
      "get_meeting_transcript",
      "get_meeting_attachment",
      "list_meeting_folders",
      "list_templates",
      "get_account_info",
    ]),
  },
  intercom: {
    name: "Intercom",
    // US-hosted workspaces. OAuth with dynamic registration, checked on 2026-12-09. EU
    // workspaces connect https://mcp.eu.intercom.com/mcp by URL.
    url: "https://mcp.intercom.com/mcp",
    auth: "oauth",
    docs: "https://developers.intercom.com/docs/guides/mcp",
    capabilities: "search conversations, contacts, companies and Help Center articles",
    // The read tools from the docs above on 2026-12-09. Notes, conversation updates, article
    // edits and Fin Operator ask.
    readOnly: new Set([
      "search",
      "fetch",
      "search_conversations",
      "get_conversation",
      "search_contacts",
      "get_contact",
      "list_companies",
      "get_company",
      "list_articles",
      "search_articles",
      "get_article",
      "list_admins",
      "list_teams",
    ]),
  },
};

/** Words that name each preset in requests: its key and aliases. */
function presetWords(preset: McpPreset) {
  return [preset, ...(mcpPresets[preset].aliases ?? [])];
}

/** The preset a word names, by key or alias, ignoring case. */
export function findMcpPreset(word: string): McpPreset | undefined {
  const normalized = word.toLowerCase();
  return mcpPreset.options.find((preset) => presetWords(preset).includes(normalized));
}

/** Every key and alias, for reserved names. */
export const mcpPresetWords: readonly string[] = mcpPreset.options.flatMap(presetWords);

const usePrefix = "(?<![\\p{L}\\p{N}_-])use\\s+";
const explicitUse = new RegExp(usePrefix + "\\S", "iu");

function mentionsAlias(text: string, alias: string, explicit: boolean) {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = explicit ? usePrefix : "(?<![\\p{L}\\p{N}_])";
  const end = explicit ? "(?![\\p{L}\\p{N}_-])" : "(?![\\p{L}\\p{N}_])";
  return new RegExp(start + escaped + end, "iu").test(text);
}

export function couldSelectMcpConnection(text: string) {
  return explicitUse.test(text) || mcpPresetWords.some((word) => mentionsAlias(text, word, false));
}

export function selectConnections<
  T extends { readonly name: string; readonly preset: McpPreset | null },
>(text: string, connections: readonly T[]): T[] {
  return connections.filter(({ name, preset }) =>
    preset
      ? presetWords(preset).some((word) => mentionsAlias(text, word, false))
      : mentionsAlias(text, name, true),
  );
}
