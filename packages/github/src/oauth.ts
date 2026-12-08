import { z } from "zod";
import { githubCall, githubClient, githubFetch } from "./client.js";

const token = z.object({ access_token: z.string().min(1) });
const installationPage = z.object({
  installations: z.array(
    z.object({
      id: z.int().positive(),
      app_id: z.int().positive(),
      account: z
        .object({ id: z.int().positive(), login: z.string().min(1), type: z.string().min(1) })
        .nullable(),
    }),
  ),
});
const user = z.object({ id: z.int().positive() });
const membership = z.object({ role: z.string(), state: z.string() });
const unavailable = z.object({ status: z.union([z.literal(403), z.literal(404)]) });

interface OAuthCode {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly code: string;
  readonly redirectUri: string;
}

export function exchangeOAuthCode(input: OAuthCode, fetcher = globalThis.fetch) {
  return githubCall("GitHub could not exchange the authorization code.", async () => {
    const response = await githubFetch(fetcher)("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        client_id: input.clientId,
        client_secret: input.clientSecret,
        code: input.code,
        redirect_uri: input.redirectUri,
      }),
    });
    if (!response.ok) throw new Error(`GitHub OAuth returned ${String(response.status)}`);
    return token.parse(await response.json()).access_token;
  });
}

export function userInstallations(userToken: string, fetcher = globalThis.fetch) {
  return githubCall("GitHub could not list your installations.", async () => {
    const client = githubClient(userToken, githubFetch(fetcher));
    const installations = [];
    for (let page = 1; ; page++) {
      const result = await client.request("GET /user/installations", { page, per_page: 100 });
      installations.push(...installationPage.parse(result.data).installations);
      if (!result.headers.link?.includes('rel="next"')) return installations;
    }
  });
}

export function canLinkInstallation(
  account: NonNullable<z.infer<typeof installationPage>["installations"][number]["account"]>,
  userToken: string,
  fetcher = globalThis.fetch,
) {
  return githubCall("GitHub could not verify installation ownership.", async () => {
    const client = githubClient(userToken, githubFetch(fetcher));
    if (account.type === "User") {
      const { data } = await client.request("GET /user");
      return user.parse(data).id === account.id;
    }
    if (account.type !== "Organization") return false;
    try {
      const { data } = await client.request("GET /user/memberships/orgs/{org}", {
        org: account.login,
      });
      const { role, state } = membership.parse(data);
      return role === "admin" && state === "active";
    } catch (error) {
      if (unavailable.safeParse(error).success) return false;
      throw error;
    }
  });
}
