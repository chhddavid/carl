import { ValidationError } from "@carl/core";
import type { ChangedFile, RepoReference } from "@carl/core";
import { z } from "zod";
import { branchNames } from "./branch.js";
import { githubCall, hasStatus, isNotFound } from "./client.js";
import type { githubClient } from "./client.js";

interface Branch extends RepoReference {
  readonly slug: string;
  readonly defaultBranch: string;
  readonly baseSha: string;
  readonly title: string;
}

const sha = z.object({ sha: z.string().min(1) });
const commit = z.object({ tree: sha });
type Client = ReturnType<typeof githubClient>;

async function refExists(client: Client, repo: RepoReference, branch: string) {
  try {
    await client.request("GET /repos/{owner}/{repo}/git/ref/{ref}", {
      ...repo,
      ref: `heads/${branch}`,
    });
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

async function createRef(client: Client, repo: RepoReference, branch: string, sha: string) {
  try {
    await client.request("POST /repos/{owner}/{repo}/git/refs", {
      ...repo,
      ref: `refs/heads/${branch}`,
      sha,
    });
    return true;
  } catch (error) {
    // Another publisher may have claimed the branch after the existence check.
    if (hasStatus(error, 409, 422) && (await refExists(client, repo, branch))) return false;
    throw error;
  }
}

export function publishBranch(
  client: Client,
  input: Branch,
  files: readonly ChangedFile[],
  signal: AbortSignal,
) {
  const { owner, repo, slug, defaultBranch } = input;
  const target = { owner, repo };
  return githubCall("GitHub could not publish the branch.", async () => {
    let commitSha: string | undefined;
    for (const branch of branchNames(slug)) {
      signal.throwIfAborted();
      // Carl opens pull requests from new branches and never pushes to the default branch.
      if (branch === defaultBranch || (await refExists(client, target, branch))) continue;
      commitSha ??= await createCommit(client, input, files, signal);
      signal.throwIfAborted();
      if (await createRef(client, target, branch, commitSha)) return branch;
    }
    throw new ValidationError("Carl couldn't find an available branch name.");
  });
}

async function createCommit(
  client: Client,
  { owner, repo, baseSha, title }: Branch,
  files: readonly ChangedFile[],
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const target = { owner, repo };
  const base = await client.request("GET /repos/{owner}/{repo}/git/commits/{commit_sha}", {
    ...target,
    commit_sha: baseSha,
  });
  const tree: (
    | { path: string; sha: null }
    | {
        path: string;
        mode: Extract<ChangedFile, { status: "changed" }>["mode"];
        type: "blob";
        sha: string;
      }
  )[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    if (file.status === "deleted") {
      tree.push({ path: file.path, sha: null });
      continue;
    }
    const blob = await client.request("POST /repos/{owner}/{repo}/git/blobs", {
      ...target,
      content: file.content,
      encoding: "base64",
    });
    tree.push({ path: file.path, mode: file.mode, type: "blob", sha: sha.parse(blob.data).sha });
  }
  signal.throwIfAborted();
  const next = await client.request("POST /repos/{owner}/{repo}/git/trees", {
    ...target,
    base_tree: commit.parse(base.data).tree.sha,
    tree,
  });
  signal.throwIfAborted();
  const created = await client.request("POST /repos/{owner}/{repo}/git/commits", {
    ...target,
    message: title,
    tree: sha.parse(next.data).sha,
    parents: [baseSha],
  });
  return sha.parse(created.data).sha;
}
