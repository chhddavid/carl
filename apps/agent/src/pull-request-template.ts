export const templatePaths = [
  ".github/pull_request_template.md",
  "docs/pull_request_template.md",
  "pull_request_template.md",
];

export async function findPullRequestTemplate(
  paths: readonly string[],
  read: (path: string) => Promise<string>,
): Promise<string | undefined> {
  for (const candidate of templatePaths) {
    const path = paths.find((name) => name.toLowerCase() === candidate);
    if (path) return read(path);
  }
}
