import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { organization } from "better-auth/plugins";

export const auth = betterAuth({
  baseURL: "https://example.test",
  database: drizzleAdapter({}, { provider: "sqlite" }),
  rateLimit: { storage: "database" },
  plugins: [organization()],
});
