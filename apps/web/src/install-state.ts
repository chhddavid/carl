import type { OrgId } from "@carl/core";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { WebEnv } from "./services.js";

const encoder = new TextEncoder();
const maxAge = 600;
const stateSchema = z.object({
  state: z.uuid(),
  sessionId: z.string().min(1),
  orgId: z.string().min(1),
  expiresAt: z.int(),
  learningConsent: z.boolean().optional(),
  installationId: z.int().positive().optional(),
});
const stateCookie = z
  .string()
  .transform((value, context): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      context.addIssue({ code: "custom", message: "Invalid installation cookie" });
      return z.NEVER;
    }
  })
  .pipe(stateSchema);
const callbackQuery = z.object({
  state: z.uuid(),
  code: z.string().min(1).optional(),
  error: z.string().min(1).optional(),
});

export interface InstallEnv extends WebEnv {
  Variables: WebEnv["Variables"] & {
    installer: { sessionId: string; orgId: OrgId; userId: string };
  };
}

export const requireInstaller: MiddlewareHandler<InstallEnv> = async (context, next) => {
  const session = await context.var.services().auth.session(context.req.raw.headers);
  if (!session) return context.redirect("/");
  if (!session.org?.canInstall) return context.redirect("/app?error=not-allowed");
  context.set("installer", {
    sessionId: session.id,
    orgId: session.org.id,
    userId: session.userId,
  });
  await next();
};

export function installState(provider: "slack" | "github", now: () => number) {
  const cookie = `carl_${provider}_install`;
  function options(origin: string): CookieOptions {
    return {
      path: `/${provider}`,
      httpOnly: true,
      secure: new URL(origin).hostname !== "localhost",
      sameSite: "Lax",
    };
  }

  const clear: MiddlewareHandler<InstallEnv> = async (context, next) => {
    deleteCookie(context, cookie, options(context.var.services().config.BETTER_AUTH_URL));
    await next();
  };

  return {
    clear,
    async create(context: Context<InstallEnv>, installationId?: number, learningConsent?: boolean) {
      const { config } = context.var.services();
      const { sessionId, orgId } = context.var.installer;
      const state = crypto.randomUUID();
      await setSignedCookie(
        context,
        cookie,
        JSON.stringify({
          state,
          sessionId,
          orgId,
          installationId,
          learningConsent,
          expiresAt: now() + maxAge * 1_000,
        }),
        config.BETTER_AUTH_SECRET,
        { ...options(config.BETTER_AUTH_URL), maxAge },
      );
      return state;
    },
    async verify(context: Context<InstallEnv>) {
      const { config } = context.var.services();
      const { sessionId, orgId } = context.var.installer;
      const stored = stateCookie.safeParse(
        await getSignedCookie(context, config.BETTER_AUTH_SECRET, cookie),
      );
      const query = callbackQuery.safeParse(context.req.query());
      if (
        !stored.success ||
        !query.success ||
        stored.data.expiresAt <= now() ||
        stored.data.sessionId !== sessionId ||
        stored.data.orgId !== orgId ||
        !timingSafeEqual(encoder.encode(stored.data.state), encoder.encode(query.data.state))
      )
        return;
      return {
        ...query.data,
        installationId: stored.data.installationId,
        learningConsent: stored.data.learningConsent,
      };
    },
  };
}
