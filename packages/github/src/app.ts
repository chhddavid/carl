import type { ChangedFile, RepoReference } from "@carl/core";
import { z } from "zod";
import { appToken, githubCall, githubClient, githubFetch, isNotFound } from "./client.js";
import { publishBranch } from "./git.js";

const installation = z.object({ id: z.int().positive() });
const credentials = z.object({ token: z.string().min(1) });
const repository = z.object({ default_branch: z.string().min(1) });
const issue = z.object({ title: z.string(), body: z.string().nullable() });
const pull = z.object({
  html_url: z.url({ protocol: /^https$/, hostname: /^github\.com$/ }),
  number: z.int().positive(),
});

type RepoInstallation = { kind: "installed"; installationId: number } | { kind: "not_installed" };

interface AppCredentials {
  readonly appId: string;
  readonly privateKey: string;
}

export const tokenPermissions = {
  read: { contents: "read", issues: "read", metadata: "read" },
  write: { contents: "write", pull_requests: "write", metadata: "read" },
} as const;

export class GitHubApp {
  private readonly fetcher;

  constructor(
    private readonly config: AppCredentials,
    fetcher = globalThis.fetch,
  ) {
    this.fetcher = githubFetch(fetcher);
  }

  private async appClient() {
    return githubClient(await appToken(this.config.appId, this.config.privateKey), this.fetcher);
  }

  repoInstallation(owner: string, repo: string): Promise<RepoInstallation> {
    return githubCall("GitHub could not check repository access.", async () => {
      const client = await this.appClient();
      try {
        const { data } = await client.request("GET /repos/{owner}/{repo}/installation", {
          owner,
          repo,
        });
        return { kind: "installed", installationId: installation.parse(data).id };
      } catch (error) {
        if (isNotFound(error)) return { kind: "not_installed" };
        throw error;
      }
    });
  }

  mintToken(installationId: number, repo: string, access: "read" | "write") {
    return githubCall("GitHub could not issue a repository token.", async () => {
      const client = await this.appClient();
      const { data } = await client.request(
        "POST /app/installations/{installation_id}/access_tokens",
        {
          installation_id: installationId,
          repositories: [repo],
          permissions: tokenPermissions[access],
        },
      );
      return credentials.parse(data).token;
    });
  }

  getIssue({ owner, repo, issue: issueNumber }: RepoReference & { issue: number }, token: string) {
    return githubCall("GitHub could not read the issue.", async () => {
      const client = githubClient(token, this.fetcher);
      const { data } = await client.request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
        owner,
        repo,
        issue_number: issueNumber,
      });
      return issue.parse(data);
    });
  }

  getRepo(repo: RepoReference, token: string) {
    return githubCall("GitHub could not read the repository.", async () => {
      const client = githubClient(token, this.fetcher);
      const { data } = await client.request("GET /repos/{owner}/{repo}", { ...repo });
      return { defaultBranch: repository.parse(data).default_branch };
    });
  }

  publishBranch(
    input: Parameters<typeof publishBranch>[1],
    files: readonly ChangedFile[],
    token: string,
    signal: AbortSignal,
  ) {
    return publishBranch(githubClient(token, this.fetcher), input, files, signal);
  }

  deleteBranch({ owner, repo, branch }: RepoReference & { branch: string }, token: string) {
    return githubCall("GitHub could not delete the branch.", async () => {
      const client = githubClient(token, this.fetcher);
      try {
        await client.request("DELETE /repos/{owner}/{repo}/git/refs/{ref}", {
          owner,
          repo,
          ref: `heads/${branch}`,
        });
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    });
  }

  openPullRequest(
    {
      owner,
      repo,
      branch,
      defaultBranch,
      title,
      body,
    }: RepoReference & { branch: string; defaultBranch: string; title: string; body: string },
    token: string,
  ) {
    return githubCall("GitHub could not open the pull request.", async () => {
      const client = githubClient(token, this.fetcher);
      const { data } = await client.request("POST /repos/{owner}/{repo}/pulls", {
        owner,
        repo,
        head: branch,
        base: defaultBranch,
        title,
        body,
      });
      const { html_url: url, number } = pull.parse(data);
      return { url, number };
    });
  }
}
