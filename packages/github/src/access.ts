import { ValidationError } from "@carl/core";
import type { CodeHost, Logger, OrgId, RepoAccess, RepoReference } from "@carl/core";
import type { GitHubApp } from "./app.js";
import { branchSlug } from "./branch.js";
import type { D1GitHubInstallations } from "./installations.js";

export function githubInstallUrl(slug: string): string {
  return `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`;
}

abstract class GitHubRepositories implements CodeHost {
  readonly installUrl: string;

  constructor(
    protected readonly app: GitHubApp,
    slug: string,
    private readonly logger: Logger,
  ) {
    this.installUrl = githubInstallUrl(slug);
  }

  abstract resolveRepoAccess(
    ...args: Parameters<CodeHost["resolveRepoAccess"]>
  ): Promise<RepoAccess>;

  abstract mintReadToken(...args: Parameters<CodeHost["mintReadToken"]>): Promise<string>;

  getRepo(...args: Parameters<CodeHost["getRepo"]>) {
    return this.app.getRepo(...args);
  }

  getIssue(...args: Parameters<CodeHost["getIssue"]>) {
    return this.app.getIssue(...args);
  }

  async openPullRequest(...[input, files, signal]: Parameters<CodeHost["openPullRequest"]>) {
    const { orgId, owner, repo, installationId, defaultBranch, title } = input;
    const target = { owner, repo };
    const access = await this.resolveRepoAccess({ ...target, orgId });
    if (access.kind !== "ok" || access.installationId !== installationId) {
      throw new ValidationError("The GitHub App no longer has access to this repository.");
    }

    signal.throwIfAborted();
    const token = await this.app.mintToken(installationId, repo, "write");
    const current = await this.app.getRepo(target, token);
    if (current.defaultBranch !== defaultBranch) {
      throw new ValidationError(
        "The default branch changed. Ask Carl to prepare the change again.",
      );
    }
    const slug = branchSlug(input.branch ?? title);
    const branch = await this.app.publishBranch({ ...input, slug }, files, token, signal);
    const publication = { ...target, branch, defaultBranch, title, body: input.body };
    try {
      return await this.app.openPullRequest(publication, token);
    } catch (error) {
      try {
        await this.app.deleteBranch(publication, token);
      } catch (cleanupError) {
        this.logger.warn("coding.branch.cleanup_failed", {
          error: cleanupError instanceof Error ? cleanupError.name : typeof cleanupError,
        });
      }
      throw error;
    }
  }
}

export class GitHubCodeHost extends GitHubRepositories {
  constructor(
    app: GitHubApp,
    private readonly installations: D1GitHubInstallations,
    slug: string,
    logger: Logger,
  ) {
    super(app, slug, logger);
  }

  async resolveRepoAccess({
    orgId,
    owner,
    repo,
  }: Parameters<CodeHost["resolveRepoAccess"]>[0]): Promise<RepoAccess> {
    const installation = await this.app.repoInstallation(owner, repo);
    if (installation.kind === "installed") {
      const { installationId } = installation;
      const linked = await this.installations.findOrgFor(installationId);
      if (linked === orgId) return { kind: "ok", installationId };
      return { kind: linked ? "other_org" : "unlinked" };
    }
    return (await this.installations.listForOrg(orgId)).length
      ? { kind: "repo_not_covered", installUrl: this.installUrl }
      : { kind: "no_installation" };
  }

  async mintReadToken(installationId: number, { repo }: RepoReference, orgId: OrgId) {
    if ((await this.installations.findOrgFor(installationId)) !== orgId) {
      throw new ValidationError("Verify repository access before requesting a token.");
    }
    return this.app.mintToken(installationId, repo, "read");
  }
}

export class SelfHostCodeHost extends GitHubRepositories {
  async resolveRepoAccess({ owner, repo }: RepoReference): Promise<RepoAccess> {
    const installation = await this.app.repoInstallation(owner, repo);
    return installation.kind === "installed"
      ? { kind: "ok", installationId: installation.installationId }
      : { kind: "no_installation" };
  }

  async mintReadToken(installationId: number, { owner, repo }: RepoReference) {
    const installation = await this.app.repoInstallation(owner, repo);
    if (installation.kind !== "installed" || installation.installationId !== installationId) {
      throw new ValidationError("Verify repository access before requesting a token.");
    }
    return this.app.mintToken(installationId, repo, "read");
  }
}
