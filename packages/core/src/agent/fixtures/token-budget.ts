// Shared measurement fixture: tool specs and a ~12 KiB JSON result.
export function toolSpecs(count: number, connectionId: string, connectionName: string) {
  return Array.from({ length: count }, (_, i) => ({
    connectionId,
    connectionName,
    name: i === 0 ? "list_issues" : i === 1 ? "get_issue" : `tool_${String(i)}`,
    description: `Lists records of kind ${String(i)} in the workspace with filters for state, assignee and labels. Returns JSON with ids, titles and URLs.`,
    inputSchema: {
      type: "object" as const,
      properties: {
        query: { type: "string" as const, description: "Text to search for" },
        limit: { type: "number" as const, description: "Maximum results" },
        cursor: { type: "string" as const, description: "Pagination cursor" },
      },
    },
  }));
}
export const bigResult = JSON.stringify({
  issues: Array.from({ length: 60 }, (_, i) => ({
    id: `ENG-${String(1000 + i)}`,
    title: `Investigate flaky checkout test number ${String(i)} on the payments page`,
    state: i % 3 ? "In Progress" : "Todo",
    assignee: `member${String(i % 7)}@example.com`,
    url: `https://linear.app/acme/issue/ENG-${String(1000 + i)}`,
  })),
});
