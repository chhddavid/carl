import { escapeSlack } from "../escape.js";
import { actions, button, context, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import type { ConnectionsHome } from "./types.js";
import type { HomeSection } from "./view.js";

const maxListed = 25;

export function connectionsSection({ mcp, github, webUrl }: ConnectionsHome): HomeSection {
  let mcpText = "*MCP:* not set up on this deployment.";
  if (mcp?.length === 0) mcpText = "*MCP:* no connections yet.";
  else if (mcp) {
    const listed = mcp
      .slice(0, maxListed)
      .map(({ name, status }) => `• ${escapeSlack(name)} · ${escapeSlack(status)}`);
    const more = mcp.length > maxListed ? [`and ${String(mcp.length - maxListed)} more`] : [];
    mcpText = ["*MCP connections:*", ...listed, ...more].join("\n");
  }
  return [
    divider,
    header("Connections"),
    section(mcpText),
    section(`*GitHub:* ${github ? "configured" : "not configured"}`),
    ...(mcp && webUrl
      ? [actions({ ...button("Manage in browser", HOME_ACTIONS.manageConnections), url: webUrl })]
      : []),
    context("Manage MCP connections with `@Carl connect` and `@Carl connections`."),
  ];
}
