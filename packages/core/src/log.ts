export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

const hidden = "[REDACTED]";
const sensitiveKey =
  /(?:^|[^a-z])(?:tokens?|secrets?|keys?|authorization|passwords?|text|prompts?)(?:[^a-z]|$)/i;
const credential = /(?:xoxb-|sk-(?:ant-)?|whsec_|rk_)[\w-]+/gi;

export function redact(value: unknown, ancestors = new Set<object>()): unknown {
  if (typeof value === "string") return value.replace(credential, hidden);
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object" || value === null) return value;
  if (ancestors.has(value)) return "[Circular]";
  if (value instanceof Error) return { name: redact(value.name) };

  ancestors.add(value);
  try {
    if (Array.isArray(value)) return value.map((item: unknown) => redact(item, ancestors));
    return Object.fromEntries(
      Object.entries(value).map(([key, item]: [string, unknown]) => {
        const normalized = key.replace(/([a-z])([A-Z])/g, "$1_$2");
        return [redact(key), sensitiveKey.test(normalized) ? hidden : redact(item, ancestors)];
      }),
    );
  } finally {
    ancestors.delete(value);
  }
}

const priorities = { debug: 0, info: 1, warn: 2, error: 3 };

export function createLogger(write: (line: string) => void, minimum: LogLevel = "info"): Logger {
  function log(level: LogLevel, event: string, fields?: LogFields): void {
    if (priorities[level] >= priorities[minimum]) {
      write(JSON.stringify(redact({ level, event, fields })));
    }
  }

  return {
    debug: (event, fields) => {
      log("debug", event, fields);
    },
    info: (event, fields) => {
      log("info", event, fields);
    },
    warn: (event, fields) => {
      log("warn", event, fields);
    },
    error: (event, fields) => {
      log("error", event, fields);
    },
  };
}
