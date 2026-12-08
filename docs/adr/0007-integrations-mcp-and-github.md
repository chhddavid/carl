# 0007: Remote MCP for integrations, a native GitHub App for code

- Status: Proposed; amended by [0020](0020-proven-libraries.md) (GitHub JWT library)
- Date: 2026-12-02

## Context
Viktor claims 9,800+ tools. Users mainly need a CRM, a project tracker, docs, payments and code. Most major SaaS now publish official remote MCP servers. The Agents SDK provides `addMcpServer` with OAuth (dynamic client registration) and token storage in Durable Object SQLite. It stores custom headers in plain text and blocks private IP ranges.

## Decision
- **MCP is the integration layer.**
  - Admins connect any remote MCP server by URL, from App Home.
  - We ship a tested catalog of official servers. Candidates: Linear, Notion, Stripe, Sentry and Atlassian. Each is verified during the build, and a server stays in the catalog only once it passes an end-to-end test.
- Connections are **workspace-wide** (shared) or **private** (one member).
  - Private connections can't be used by scheduled tasks unless their owner created the task.
  - Each tool inherits the workspace tool policy (ADR 0012).
- Secrets and tokens are encrypted with a workspace key derived from a Worker secret before they are stored. Plain-text headers are never stored.
- **GitHub is native**, through a Carl GitHub App with repo-scoped permissions (contents, issues and pull requests: write). JWTs are signed with WebCrypto, from a private key converted to PKCS#8 and stored as a secret. Installation tokens are minted per task, scoped to the target repo, and passed into the sandbox only for that task.

## Consequences
- Broad coverage on day 1 without building connectors.
- Integration quality depends on third-party MCP servers. The curated list shields users from broken ones.
- Self-hosters must create their own GitHub App. We provide an app manifest for one-click creation.

## Alternatives considered
- Pipedream or Composio for 2,000+ connectors: a paid dependency with vendor lock-in.
- GitHub via MCP: GitHub's MCP server is fine for reads, but pushing code from the sandbox needs native tokens anyway.
