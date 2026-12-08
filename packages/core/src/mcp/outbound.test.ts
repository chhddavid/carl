import { describe, expect, it, vi } from "vitest";
import { checkOutboundUrl, guardedMcpFetch } from "./outbound.js";
import { selectConnections } from "./presets.js";

describe("MCP destinations", () => {
  it.each([
    "http://example.com",
    "https://user:secret@example.com",
    "https://127.1",
    "https://2130706433",
    "https://10.0.0.5",
    "https://192.168.0.1",
    "https://172.16.0.1",
    "https://100.100.100.200",
    "https://169.254.169.254",
    "https://[::1]",
    "https://[fd00::1]",
    "https://[fe80::a]",
    "https://[::ffff:127.0.0.1]",
    "https://[::ffff:a00:1]",
    "https://localhost.",
    "https://sub.localhost",
    "https://service.local",
    "https://host.internal",
  ])("blocks %s", (url) => {
    expect(() => checkOutboundUrl(url, { allowPrivate: false })).toThrow("public HTTPS");
  });

  it("allows HTTPS and supports opting into local HTTP for development", () => {
    expect(checkOutboundUrl("https://api.example.com:8443/mcp", { allowPrivate: false }).port).toBe(
      "8443",
    );
    expect(checkOutboundUrl("http://127.0.0.1:8787/mcp", { allowPrivate: true }).hostname).toBe(
      "127.0.0.1",
    );
    expect(() => checkOutboundUrl("file:///tmp/mcp", { allowPrivate: true })).toThrow();
  });

  it("does not follow a redirect to a private IP", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.redirect("https://169.254.169.254/metadata", 302));
    const guarded = guardedMcpFetch({ allowPrivate: false }, fetcher);
    await expect(guarded("https://outside.example.com")).rejects.toThrow("public HTTPS");
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0]?.[0]).toHaveProperty("redirect", "manual");
  });

  it("does not forward credentials through cross-origin redirects", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.redirect("https://other.example.com", 302))
      .mockResolvedValueOnce(new Response("ok"));
    const guarded = guardedMcpFetch({ allowPrivate: false }, fetcher);
    await guarded("https://outside.example.com", { headers: { authorization: "Bearer fixture" } });
    const redirected = fetcher.mock.calls[1]?.[0];
    expect(redirected instanceof Request && redirected.headers.has("authorization")).toBe(false);
    fetcher.mockResolvedValueOnce(Response.redirect("https://other.example.com", 307));
    await expect(
      guarded("https://outside.example.com", { method: "POST", body: "secret" }),
    ).rejects.toThrow("protected request");
  });
});

it("selects whole connection names or presets with no model routing", () => {
  const connections = [
    { name: "Linear", preset: "linear" },
    { name: "Research API", preset: "tavily" },
    { name: "a.b", preset: null },
  ] as const;
  expect(selectConnections("what are my open Linear issues?", connections)).toEqual([
    connections[0],
  ]);
  expect(selectConnections("use tavily to find recent results", connections)).toEqual([
    connections[1],
  ]);
  // Custom connections need the explicit "use <name>" form.
  expect(selectConnections("Try Research API and a.b", connections)).toEqual([]);
  expect(selectConnections("use a.b for this", connections)).toEqual([connections[2]]);
  expect(selectConnections("linearized results from axb", connections)).toEqual([]);
  expect(selectConnections("what's due this week?", connections)).toEqual([]);
});
