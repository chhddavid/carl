import { parseAgentEnv } from "@carl/config";
import { CarlError, createLogger } from "@carl/core";
import type { LogLevel } from "@carl/core";

export const agentConfig = parseAgentEnv;

export function agentLogger(level?: LogLevel) {
  return createLogger((line) => {
    globalThis.console.log(line);
  }, level);
}

export function errorCode(error: unknown): string {
  if (error instanceof CarlError && typeof error.code === "string") return error.code;
  if (error instanceof AggregateError) return errorCode(error.errors[0]);
  return "upstream";
}
