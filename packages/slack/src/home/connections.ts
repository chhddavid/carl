import { mcpPreset, mcpPresets } from "@carl/core";
import { escapeSlack } from "../escape.js";
import { actions, button, context, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import type { McpPreset } from "@carl/core";
import type { ConnectionsHome } from "./types.js";
import type { HomeSection } from "./view.js";

const maxListed = 25;

/**
 * The presets that no connection is named after yet, with their `connect` commands, then the
 * ones this deployment can't sign in to.
 */
function presetHint(
  connected: readonly { readonly name: string }[],
  notSetUp: readonly McpPreset[],
) {
  const names = new Set(connected.map(({ name }) => name.toLowerCase()));
  const open = mcpPreset.options.filter(
    (preset) => !names.has(mcpPresets[preset].name.toLowerCase()),
  );
  const ready = open.filter((preset) => !notSetUp.includes(preset));
  const missing = open.filter((preset) => notSetUp.includes(preset));
  const listed = ready.map((preset) => `${mcpPresets[preset].name} (\`connect ${preset}\`)`);
  return (
    (listed.length ? ` Presets: ${listed.join(", ")}.` : "") +
    (missing.length
      ? ` Not set up on this deployment: ${missing.map((preset) => mcpPresets[preset].name).join(", ")}.`
      : "")
  );
}

export function connectionsSection({
  mcp,
  notSetUp,
  github,
  webUrl,
}: ConnectionsHome): HomeSection {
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
    context(
      "Manage MCP connections with `@Carl connect` and `@Carl connections`." +
        (mcp ? presetHint(mcp, notSetUp ?? []) : ""),
    ),
  ];
}
