import { UpstreamError } from "@carl/core";
import { Octokit } from "@octokit/core";
import githubAppJwt from "universal-github-app-jwt";
import { z } from "zod";

const requestStatus = z.object({ status: z.int() });

export function isNotFound(error: unknown): boolean {
  return hasStatus(error, 404);
}

export function hasStatus(error: unknown, ...statuses: number[]): boolean {
  const status = requestStatus.safeParse(error).data?.status;
  return status !== undefined && statuses.includes(status);
}

export function githubClient(token: string, fetcher: typeof fetch) {
  return new Octokit({
    auth: token,
    request: { fetch: fetcher },
  });
}

export function githubFetch(fetcher: typeof fetch): typeof fetch {
  return async (request, init) => {
    const signal = AbortSignal.timeout(15_000);
    const response = await fetcher(request, {
      ...init,
      redirect: "manual",
      signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
    });
    if (response.status >= 300 && response.status < 400)
      throw new UpstreamError("Unexpected GitHub redirect.");
    return response;
  };
}

export async function appToken(appId: string, privateKey: string): Promise<string> {
  const result = await githubAppJwt({ id: appId, privateKey });
  return result.token;
}

export async function githubCall<T>(message: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (cause) {
    throw new UpstreamError(message, { cause });
  }
}
