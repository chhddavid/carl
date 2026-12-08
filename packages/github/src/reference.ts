import type { GitHubReference } from "@carl/core";
import { z } from "zod";

const owner = z.string().regex(/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i);
const repo = z
  .string()
  .regex(/^[a-z\d_.-]{1,100}$/i)
  .refine((value) => value !== "." && value !== "..");
const issueNumber = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.int().positive());
const link = /(?:^|[\s<([{"'])https:\/\/github\.com\/([^\s<>|"'()\[\]{}]+)/gi;

export function parseGitHubReference(text: string): GitHubReference | undefined {
  for (const match of text.matchAll(link)) {
    const path = match[1]?.replace(/[.,!;:]+$/, "").split(/[?#]/, 1)[0];
    const [ownerPart, repoPart, kind, number, ...rest] = (path ?? "").replace(/\/$/, "").split("/");
    const account = owner.safeParse(ownerPart);
    const name = repo.safeParse(repoPart);
    if (!account.success || !name.success || rest.length) continue;
    const target = { owner: account.data, repo: name.data };
    if (kind === undefined) return target;
    const issue = issueNumber.safeParse(number);
    if (!issue.success) continue;
    if (kind === "issues") return { ...target, issue: issue.data };
    if (kind === "pull") return target;
  }
}
