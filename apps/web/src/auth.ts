import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import type { parseWebEnv } from "@carl/config";
import { ValidationError, orgId } from "@carl/core";
import { member, orgs } from "@carl/db";
import type { createDb } from "@carl/db";
import { betterAuth } from "better-auth";
import { symmetricEncrypt } from "better-auth/crypto";
import { organization } from "better-auth/plugins/organization";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { logAuthError } from "./log.js";
import { provisionPersonalOrg } from "./provision.js";

const profile = z.object({
  "https://slack.com/user_id": z.string().min(1),
  email: z.email(),
  email_verified: z.literal(true),
  name: z.string().optional(),
  picture: z.url({ protocol: /^https$/ }).optional(),
});
const membership = z.object({ role: z.string() });
const signInErrorUrl = "/?error=signin";

/**
 * Better Auth only turns its limiter on by itself when NODE_ENV is production, which a Worker
 * never sees, and its default store lives in one isolate. Counts are kept in D1 instead, per
 * visitor IP (cf-connecting-ip, set from the edge's X-Visitor-IP when its secret matches).
 */
const AUTH_RATE_LIMIT = {
  enabled: true,
  storage: "database",
  window: 60,
  max: 100,
  customRules: {
    // Each attempt writes a verification row: a person needs a few clicks, never ten a minute.
    "/sign-in/*": { window: 60, max: 10 },
    // Slack returning a real user to finish signing in is never refused.
    "/callback/*": false,
  },
} as const;

export function createWebAuth(
  db: ReturnType<typeof createDb>,
  config: ReturnType<typeof parseWebEnv>,
  now: () => number,
  /** Runs once a Slack sign-in created the user, with that request's headers. Never throws. */
  onSignUp?: (userId: string, headers: Headers | undefined) => Promise<void>,
) {
  // Better Auth encrypts access and refresh tokens. Its ID token field needs a separate hook.
  const sealIdToken = async ({ idToken }: { idToken?: string | null | undefined }) => {
    if (idToken) {
      return {
        data: {
          idToken: await symmetricEncrypt({ key: config.BETTER_AUTH_SECRET, data: idToken }),
        },
      };
    }
  };

  const auth = betterAuth({
    baseURL: config.BETTER_AUTH_URL,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.BETTER_AUTH_URL],
    database: drizzleAdapter(db, { provider: "sqlite" }),
    rateLimit: AUTH_RATE_LIMIT,
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      useSecureCookies: new URL(config.BETTER_AUTH_URL).hostname !== "localhost",
    },
    telemetry: { enabled: false },
    logger: { level: "error", log: logAuthError },
    onAPIError: { errorURL: signInErrorUrl },
    socialProviders: {
      slack: {
        clientId: config.SLACK_CLIENT_ID,
        clientSecret: config.SLACK_CLIENT_SECRET,
        mapProfileToUser(value) {
          const parsed = profile.safeParse(value);
          if (!parsed.success) throw new ValidationError("Invalid Slack sign-in profile");
          return { name: parsed.data.name ?? "", email: parsed.data.email, emailVerified: true };
        },
      },
    },
    account: { encryptOAuthTokens: true },
    disabledPaths: ["/get-access-token", "/refresh-token", "/account-info"],
    databaseHooks: {
      user: {
        create: {
          async after(user, context) {
            await onSignUp?.(user.id, context?.request?.headers ?? context?.headers);
          },
        },
      },
      account: {
        create: { before: sealIdToken },
        update: { before: sealIdToken },
      },
      session: {
        create: {
          async before(session) {
            const activeOrganizationId = await provisionPersonalOrg(db, session.userId, now());
            return { data: { activeOrganizationId } };
          },
        },
      },
    },
    plugins: [
      organization({
        allowUserToCreateOrganization: false,
        organizationHooks: {
          async afterCreateOrganization({ organization }) {
            await db
              .insert(orgs)
              .values({
                id: organization.id,
                createdAt: organization.createdAt.getTime(),
              })
              .onConflictDoNothing();
          },
        },
      }),
    ],
  });
  return auth;
}

export function webAuth(db: ReturnType<typeof createDb>, auth: ReturnType<typeof createWebAuth>) {
  return {
    handle: auth.handler,
    // Through the HTTP handler, not auth.api, so the sign-in rate limit applies to the form too.
    signIn(headers: Headers) {
      const forwarded = new Headers(headers);
      forwarded.set("content-type", "application/json");
      forwarded.delete("content-length");
      return auth.handler(
        new Request(new URL("/api/auth/sign-in/social", auth.options.baseURL), {
          method: "POST",
          headers: forwarded,
          body: JSON.stringify({
            provider: "slack",
            callbackURL: "/app",
            errorCallbackURL: signInErrorUrl,
          }),
        }),
      );
    },
    signOut: (headers: Headers) => auth.api.signOut({ headers, asResponse: true }),
    async session(headers: Headers) {
      const signedIn = await auth.api.getSession({ headers, query: { disableRefresh: true } });
      if (!signedIn) return null;

      const { session, user } = signedIn;
      const active = orgId.safeParse(session.activeOrganizationId);
      const identity = { id: session.id, email: user.email, userId: user.id };
      if (!active.success) return { ...identity, org: null };

      const row = await db
        .select({ role: member.role })
        .from(member)
        .innerJoin(orgs, eq(member.organizationId, orgs.id))
        .where(and(eq(member.userId, user.id), eq(member.organizationId, active.data)))
        .get();
      if (!row) return { ...identity, org: null };
      const parsed = membership.safeParse(row);
      if (!parsed.success) throw new ValidationError("Invalid organization membership");
      const roles = parsed.data.role.split(",");
      return {
        ...identity,
        org: { id: active.data, canInstall: roles.includes("owner") || roles.includes("admin") },
      };
    },
  };
}
