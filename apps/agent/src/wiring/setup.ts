import { agentConfig } from "./config.js";

export function selfHostSetup(env: Env) {
  if (env.CARL_MODE === "hosted") return;
  const config = agentConfig(env);
  return {
    signingSecret: config.SLACK_SIGNING_SECRET,
    githubConfigured: Boolean(
      config.GITHUB_APP_ID && config.GITHUB_APP_SLUG && config.GITHUB_APP_PRIVATE_KEY,
    ),
    sandboxAvailable: Boolean(env.CODE_SANDBOX),
  };
}
