import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { parse } from "jsonc-parser";

function readConfig(path) {
  const errors = [];
  const config = parse(readFileSync(new URL(path, import.meta.url), "utf8"), errors, {
    allowTrailingComma: true,
  });
  if (errors.length) throw new Error(`Invalid JSONC in ${path}.`);
  return config;
}

const root = readConfig("../../../wrangler.jsonc");
const sandbox = readConfig("../wrangler.jsonc").env?.sandbox;
if (typeof root.name !== "string" || !root.name.trim()) {
  throw new Error("Set the Worker name in the root wrangler.jsonc before deploying.");
}
if (!isDeepStrictEqual(root.queues, sandbox?.queues)) {
  throw new Error(
    "Update env.sandbox.queues in apps/agent/wrangler.jsonc to match the queues in the root wrangler.jsonc.",
  );
}

const wrangler = fileURLToPath(
  new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url),
);
const result = spawnSync(
  process.execPath,
  [wrangler, "deploy", "--env", "sandbox", "--name", root.name, ...process.argv.slice(2)],
  { cwd: new URL("..", import.meta.url), stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
