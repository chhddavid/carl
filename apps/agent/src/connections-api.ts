import { NotInstalledError, memberId, orgId, workspaceId } from "@carl/core";
import { getAgentByName } from "agents";
import { WorkerEntrypoint } from "cloudflare:workers";
import { z } from "zod";
import type { WebCommandRequest, WebCommandResult, WebConnections } from "./mcp/workspace.js";
import { agentConfig } from "./wiring/config.js";
import { modeServices } from "./wiring/mode.js";

const caller = z.object({ workspaceId, memberId, orgId });
type Caller = z.input<typeof caller>;

const notInstalled: WebConnections = { role: "ineligible", connections: [], notSetUp: [] };

/**
 * Hosted only: the web app's Connections page, over a service binding. The web app has already
 * signed the member in with Slack; Carl checks the workspace belongs to their organization and,
 * in the workspace, that the member may see or change connections, as it does in Slack.
 */
export class ConnectionsApi extends WorkerEntrypoint<Env> {
  /** The workspace, when it is installed for this organization in hosted mode. */
  private async workspace(raw: Caller) {
    const { workspaceId: workspace, memberId: member, orgId: org } = caller.parse(raw);
    const config = agentConfig(this.env);
    if (config.CARL_MODE !== "hosted" || !config.mcp) return undefined;
    try {
      const installed = await modeServices(this.env, config).credentials(workspace);
      if (installed.orgId !== org) return undefined;
    } catch (error) {
      if (error instanceof NotInstalledError) return undefined;
      throw error;
    }
    const stub = await getAgentByName(this.env.WORKSPACE_AGENT, workspace);
    return { stub, actor: { memberId: member, orgId: org } };
  }

  async list(raw: Caller): Promise<WebConnections> {
    const found = await this.workspace(raw);
    return found ? found.stub.mcpWebConnections(found.actor) : notInstalled;
  }

  async run(
    raw: Caller & { readonly action: WebCommandRequest["action"] },
  ): Promise<WebCommandResult> {
    const found = await this.workspace(raw);
    if (!found) return { kind: "message", text: "Carl isn't installed in that Slack workspace." };
    return found.stub.mcpWebCommand({ actor: found.actor, action: raw.action });
  }
}
