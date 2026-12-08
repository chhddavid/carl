import { z } from "zod";

export interface RepoReference {
  readonly owner: string;
  readonly repo: string;
}

export interface GitHubReference extends RepoReference {
  readonly issue?: number;
}

export const changedFile = z.discriminatedUnion("status", [
  z.object({ path: z.string().min(1), status: z.literal("deleted") }),
  z.object({
    path: z.string().min(1),
    status: z.literal("changed"),
    mode: z.enum(["100644", "100755", "120000"]),
    content: z.union([z.base64(), z.literal("")]),
  }),
]);
export type ChangedFile = z.infer<typeof changedFile>;

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly truncated: boolean;
}

export interface CodeWorkspace {
  start(): Promise<void>;
  clone(
    repo: RepoReference & { defaultBranch: string },
    token: string,
    timeoutSec: number,
  ): Promise<string>;
  run(
    command: string,
    cwd: string,
    timeoutSec: number,
    signal?: AbortSignal,
  ): Promise<CommandResult>;
  readFile(path: string, timeoutSec: number, signal?: AbortSignal): Promise<string>;
  readLines(
    path: string,
    range: { offset: number; limit?: number },
    timeoutSec: number,
    signal?: AbortSignal,
  ): Promise<{ content: string; totalLines: number; truncated: boolean }>;
  writeFile(path: string, content: string, timeoutSec: number, signal?: AbortSignal): Promise<void>;
  readPullRequestTemplate(timeoutSec: number): Promise<string | undefined>;
  changedFiles(base: string, timeoutSec: number): Promise<readonly ChangedFile[]>;
  destroy(): Promise<void>;
}
