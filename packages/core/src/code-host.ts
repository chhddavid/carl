import type { ChangedFile, GitHubReference, RepoReference } from "./code-workspace.js";
import type { OrgId } from "./ids.js";

export type RepoAccess =
  | { kind: "ok"; installationId: number }
  | { kind: "no_installation" }
  | { kind: "unlinked" }
  | { kind: "repo_not_covered"; installUrl: string }
  | { kind: "other_org" };

interface PullRequestInput extends RepoReference {
  readonly orgId: OrgId;
  readonly installationId: number;
  readonly defaultBranch: string;
  readonly baseSha: string;
  readonly title: string;
  readonly body: string;
  readonly branch?: string | undefined;
}

export interface CodeHost {
  resolveRepoAccess(input: RepoReference & { orgId: OrgId }): Promise<RepoAccess>;
  mintReadToken(installationId: number, repo: RepoReference, orgId: OrgId): Promise<string>;
  getRepo(repo: RepoReference, token: string): Promise<{ defaultBranch: string }>;
  getIssue(
    repo: GitHubReference & { issue: number },
    token: string,
  ): Promise<{ title: string; body: string | null }>;
  openPullRequest(
    input: PullRequestInput,
    files: readonly ChangedFile[],
    signal: AbortSignal,
  ): Promise<{ url: string; number: number }>;
}
