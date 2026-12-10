import { ingress } from "./ingress.js";
import { handleQueue } from "./queue.js";
import { bootstrapKnowledge } from "./wiring/knowledge-bootstrap.js";

export { CodeSandbox } from "./sandbox.js";
export { ConnectionsApi } from "./connections-api.js";
export { ThreadAgent } from "./thread-agent.js";
export { WorkspaceAgent } from "./workspace-agent.js";

const queue: NonNullable<ExportedHandler<Env>["queue"]> = handleQueue;
export default {
  fetch: ingress.fetch,
  queue,
  scheduled: bootstrapKnowledge,
} satisfies ExportedHandler<Env>;
