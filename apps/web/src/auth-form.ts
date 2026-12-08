import { UpstreamError } from "@carl/core";
import type { WebEnv } from "./services.js";

type Services = ReturnType<WebEnv["Variables"]["services"]>;

export async function authForm(request: Request, services: Services, action: "signIn" | "signOut") {
  if (request.headers.get("Origin") !== services.config.BETTER_AUTH_URL) {
    return new Response("Invalid request origin", { status: 403 });
  }

  const response = await services.auth[action](request.headers);
  const location = action === "signIn" ? response.headers.get("location") : "/";
  if (!response.ok || !location)
    throw new UpstreamError("Could not complete the authentication request");
  const headers = new Headers({ Location: location });
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}
