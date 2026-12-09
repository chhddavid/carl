import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  buildDirectory: "dist/site",
  // Until the hirecarl.com zone moves into the Carl account, an edge Worker forwards hirecarl.com
  // to this Worker's workers.dev host, so form posts arrive with an Origin that differs from the
  // request URL. Allow the public origin for actions (ADR 0033).
  allowedActionOrigins: ["hirecarl.com"],
} satisfies Config;
