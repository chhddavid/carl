import { expect, it, vi } from "vitest";
import { findPullRequestTemplate } from "../src/pull-request-template.js";

it("finds a template case-insensitively in GitHub's directory order", async () => {
  const read = vi.fn<(path: string) => Promise<string>>().mockResolvedValue("## Changes");
  await expect(
    findPullRequestTemplate(
      [
        "PULL_REQUEST_TEMPLATE.md",
        "docs/pull_request_template.md",
        ".GITHUB/Pull_Request_Template.MD",
      ],
      read,
    ),
  ).resolves.toBe("## Changes");
  expect(read).toHaveBeenCalledExactlyOnceWith(".GITHUB/Pull_Request_Template.MD");
});

it.each(["docs/PULL_REQUEST_TEMPLATE.md", "Pull_Request_Template.md"])(
  "accepts %s",
  async (path) => {
    await expect(findPullRequestTemplate([path], () => Promise.resolve(""))).resolves.toBe("");
  },
);

it("ignores files outside the supported template locations", async () => {
  const read = vi.fn<(path: string) => Promise<string>>();
  const paths = [".github/PULL_REQUEST_TEMPLATE/feature.md", "nested/pull_request_template.md"];
  await expect(findPullRequestTemplate(paths, read)).resolves.toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});
