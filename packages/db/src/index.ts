import { drizzle } from "drizzle-orm/d1";
import * as authSchema from "./auth-schema.js";
import * as schema from "./schema.js";

export * from "./auth-schema.js";
export * from "./schema.js";

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema: { ...schema, ...authSchema } });
}
