import { ProviderBusyError, ValidationError, changedFile, withAbort } from "@carl/core";
import type { CodeWorkspace, CommandResult } from "@carl/core";
import { z } from "zod";
import { findPullRequestTemplate, templatePaths } from "./pull-request-template.js";
import type { CodeSandbox } from "./sandbox.js";

const checkout = "/workspace/repo";
const script = "/usr/local/lib/carl/checkout.py";
const python = ["python3", "-I", script];
const templateLimit = 8 * 1024;
const changeSet = z.array(changedFile).max(200);
const fileLines = z.object({
  content: z.string(),
  totalLines: z.int().nonnegative(),
  truncated: z.boolean(),
});
const gitSha = z.string().regex(/^[0-9a-f]{40}$/);
const helper = String.raw`!f() {
  if [ "$1" = get ]; then
    printf 'username=x-access-token\npassword=%s\n' "$GITHUB_TOKEN"
  fi
}; f`;

// Cloudflare's wording when the account or app has no container instance free.
const noCapacity =
  /no container instance (is )?available|max(imum)? (number of )?(concurrent |running )?(container )?instances|capacity|too many (running )?containers/i;

/** A full container pool is reported like a busy provider: try again in a minute, no charge. */
export function asCapacityError(error: unknown): unknown {
  return error instanceof Error && noCapacity.test(error.message)
    ? new ProviderBusyError({ cause: error })
    : error;
}

async function withCapacity<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw asCapacityError(error);
  }
}

function checked(result: CommandResult, message: string): string {
  if (result.exitCode === 0 && !result.truncated) return result.stdout;
  const validation = /^CARL_VALIDATION: (.+)$/m.exec(result.stderr)?.[1];
  throw new ValidationError(validation ?? message);
}

/** Runs one sandbox command, cancelling it in the container when `signal` aborts. */
export async function sandboxExec(
  sandbox: DurableObjectStub<CodeSandbox>,
  input: Parameters<CodeSandbox["exec"]>[0],
  signal?: AbortSignal,
) {
  if (!signal) return sandbox.exec(input);
  const commandId = crypto.randomUUID();
  const cancel = () => {
    // The sandbox also has its own command deadline if the cancellation RPC fails.
    void sandbox.cancelExec(commandId).catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await withAbort(signal, () => sandbox.exec(input, commandId));
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function codeWorkspace(sandbox: DurableObjectStub<CodeSandbox>): CodeWorkspace {
  const exec = (input: Parameters<CodeSandbox["exec"]>[0], signal?: AbortSignal) =>
    sandboxExec(sandbox, input, signal);

  return {
    async start() {
      await withCapacity(async () => {
        await sandbox.destroy();
        await sandbox.start();
      });
    },
    async clone({ owner, repo, defaultBranch }, token, timeoutSec) {
      const deadline = Date.now() + timeoutSec * 1_000;
      // The container boots on its first command, so a full pool can also surface here.
      const result = await withCapacity(() =>
        sandbox.exec({
          argv: [
            "git",
            "-c",
            "credential.helper=",
            "-c",
            `credential.https://github.com.helper=${helper}`,
            "clone",
            "--quiet",
            "--depth=1",
            "--branch",
            defaultBranch,
            "--",
            `https://github.com/${owner}/${repo}.git`,
            checkout,
          ],
          env: { GITHUB_TOKEN: token, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" },
          timeoutSec: Math.min(90, timeoutSec),
          maxOutputBytes: 4_096,
        }),
      );
      if (result.exitCode !== 0) throw new ValidationError("Carl couldn't clone the repository.");
      const remaining = Math.floor((deadline - Date.now()) / 1_000) - 5;
      if (remaining < 1) throw new ValidationError("Carl ran out of time preparing the checkout.");
      const setup = await sandbox.exec({
        argv: [
          "sh",
          "-ec",
          '"$1" -I "$2" prepare && git rev-parse HEAD',
          "setup",
          "python3",
          script,
        ],
        cwd: checkout,
        timeoutSec: Math.min(30, remaining),
        maxOutputBytes: 4_096,
      });
      return gitSha.parse(checked(setup, "Carl couldn't prepare the checkout.").trim());
    },
    run(command, cwd, timeoutSec, signal) {
      return exec(
        {
          argv: [...python, "run", cwd, command],
          unprivileged: true,
          timeoutSec,
          maxOutputBytes: 16 * 1024,
        },
        signal,
      );
    },
    async readFile(path, timeoutSec, signal) {
      const result = await exec(
        {
          argv: [...python, "read", path],
          unprivileged: true,
          timeoutSec,
          maxOutputBytes: 512 * 1024,
        },
        signal,
      );
      return checked(result, "Carl couldn't read the file.");
    },
    async readLines(path, { offset, limit }, timeoutSec, signal) {
      const result = await exec(
        {
          argv: [
            ...python,
            "read-lines",
            path,
            String(offset),
            limit === undefined ? "" : String(limit),
          ],
          unprivileged: true,
          timeoutSec,
          maxOutputBytes: 100 * 1024,
        },
        signal,
      );
      const data: unknown = JSON.parse(checked(result, "Carl couldn't read the file."));
      return fileLines.parse(data);
    },
    async writeFile(path, content, timeoutSec, signal) {
      const result = await exec(
        {
          argv: [...python, "write", path],
          unprivileged: true,
          stdin: content,
          timeoutSec,
          maxOutputBytes: 4_096,
        },
        signal,
      );
      checked(result, "Carl couldn't write the file.");
    },
    async readPullRequestTemplate(timeoutSec) {
      const result = await exec({
        argv: [
          "git",
          "ls-files",
          "-z",
          "--",
          ...templatePaths.map((path) => `:(icase,literal)${path}`),
        ],
        cwd: checkout,
        unprivileged: true,
        timeoutSec,
        maxOutputBytes: 4_096,
      });
      const paths = checked(result, "Carl couldn't look up the pull request template.").split("\0");
      return findPullRequestTemplate(paths, async (path) => {
        const output = await exec({
          argv: [...python, "read-prefix", path, String(templateLimit)],
          unprivileged: true,
          timeoutSec,
          maxOutputBytes: templateLimit,
        });
        return checked(output, "Carl couldn't read the pull request template.");
      });
    },
    async changedFiles(base, timeoutSec) {
      const result = await exec({
        argv: [...python, "changes", gitSha.parse(base)],
        unprivileged: true,
        timeoutSec,
        maxOutputBytes: 8 * 1024 * 1024,
      });
      const data: unknown = JSON.parse(checked(result, "Carl couldn't read the changes."));
      return changeSet.parse(data);
    },
    destroy: () => sandbox.destroy(),
  };
}
