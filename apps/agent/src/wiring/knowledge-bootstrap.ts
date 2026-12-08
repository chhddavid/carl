import { getAgentByName } from "agents";
import { agentConfig, agentLogger, errorCode } from "./config.js";
import { modeServices } from "./mode.js";

export async function bootstrapKnowledge(_controller: ScheduledController, env: Env) {
  const config = agentConfig(env);
  const services = modeServices(env, config);
  const logger = agentLogger(config.LOG_LEVEL);
  await services.retryKnowledgeWipes?.(logger);
  if (!config.CARL_CHANNEL_LEARNING) return;
  let after = "";
  for (;;) {
    const workspaces = await services.learningWorkspaces(after);
    for (const workspaceId of workspaces) {
      try {
        const workspace = await getAgentByName(env.WORKSPACE_AGENT, workspaceId);
        await workspace.startKnowledge(workspaceId);
      } catch (error) {
        logger.warn("knowledge.bootstrap.failed", { workspaceId, code: errorCode(error) });
      }
    }
    const last = workspaces.at(-1);
    if (!last || workspaces.length < 100) break;
    after = last;
  }
}
