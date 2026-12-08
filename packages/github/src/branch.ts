const slugLimit = 40;

export function branchSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-/, "")
      .slice(0, slugLimit)
      .replace(/-$/, "") || "change"
  );
}

export function* branchNames(slug: string): Generator<string> {
  const candidate = (suffix: string) =>
    `carl/${slug.slice(0, slugLimit - suffix.length).replace(/-$/, "")}${suffix}`;
  yield candidate("");
  for (let number = 2; number <= 9; number++) yield candidate(`-${String(number)}`);
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(3));
    const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    yield candidate(`-${suffix}`);
  }
}
