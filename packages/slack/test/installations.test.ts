import {
  InstallationConflictError,
  NotInstalledError,
  ValidationError,
  memberId,
  orgId,
  workspaceId,
} from "@carl/core";
import type { OrgId, WorkspaceId } from "@carl/core";
import { createDb, orgs, slackInstallations } from "@carl/db";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { D1SlackInstallations, importTokenKey } from "../src/index.js";

const db = createDb(env.DB);
const store = new D1SlackInstallations(env.DB, await importTokenKey(btoa("x".repeat(32))));
const botUserId = memberId.parse("U_bot");
const installerUserId = memberId.parse("U_installer");

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await db.insert(orgs).values(
    ["org-link", "org-a", "org-b", "org-race-a", "org-race-b"].map((id) => ({
      id,
      createdAt: 0,
    })),
  );
});

function install(teamId: WorkspaceId, orgId: OrgId, botToken = "xoxb-fixture") {
  return { teamId, orgId, botUserId, botToken, installerUserId };
}

it("links, reinstalls and removes a workspace", async () => {
  const team = workspaceId.parse("T_link");
  const org = orgId.parse("org-link");
  const original = install(team, org);
  await store.link(original, 10);

  expect(await store.find(team)).toEqual({ orgId: org, botUserId, installedAt: 10 });
  expect(await store.botToken(team)).toBe(original.botToken);
  expect(await store.listForOrg(org)).toEqual([{ teamId: team, botUserId, installedAt: 10 }]);

  const updated = {
    ...original,
    teamName: "Fixture workspace",
    botUserId: memberId.parse("U_new_bot"),
    botToken: "xoxb-fixture-new",
    installerUserId: memberId.parse("U_new_installer"),
  };
  await store.link(updated, 20);
  expect(await store.find(team)).toEqual({
    orgId: org,
    botUserId: updated.botUserId,
    installedAt: 20,
  });
  expect(await store.botToken(team)).toBe(updated.botToken);
  expect(await store.listForOrg(org)).toEqual([
    { teamId: team, teamName: updated.teamName, botUserId: updated.botUserId, installedAt: 20 },
  ]);
  const row = await db
    .select()
    .from(slackInstallations)
    .where(eq(slackInstallations.teamId, team))
    .get();
  expect(row?.installedBy).toBe(updated.installerUserId);
  expect(await store.installer(team)).toBe(updated.installerUserId);
  expect(row?.botTokenSealed).toMatch(/^v1\./);
  expect(row?.botTokenSealed).not.toContain(updated.botToken);

  await store.remove(team, 19);
  expect(await store.find(team)).toBeDefined();
  await store.remove(team, 20);
  expect(await store.installer(team)).toBeUndefined();
  await store.remove(team);
  expect(await store.find(team)).toBeUndefined();
  await expect(store.botToken(team)).rejects.toBeInstanceOf(NotInstalledError);
  expect(await store.listForOrg(org)).toEqual([]);
});

it("isolates teams and refuses a token copied from another team's row", async () => {
  const teamA = workspaceId.parse("T_a");
  const teamB = workspaceId.parse("T_b");
  const orgA = orgId.parse("org-a");
  const orgB = orgId.parse("org-b");
  const tokenA = "xoxb-fixture-a";
  const tokenB = "xoxb-fixture-b";
  await store.link(install(teamA, orgA, tokenA), 10);
  await store.link(install(teamB, orgB, tokenB), 10);

  await expect(store.link(install(teamA, orgB, tokenB), 20)).rejects.toBeInstanceOf(
    InstallationConflictError,
  );
  expect(await store.find(teamA)).toEqual({ orgId: orgA, botUserId, installedAt: 10 });
  expect(await store.botToken(teamA)).toBe(tokenA);
  expect(await store.botToken(teamB)).toBe(tokenB);
  expect((await store.listForOrg(orgA)).map(({ teamId }) => teamId)).toEqual([teamA]);
  expect((await store.listForOrg(orgB)).map(({ teamId }) => teamId)).toEqual([teamB]);

  await env.DB.prepare(
    `
    UPDATE slack_installations
    SET bot_token_sealed = (SELECT bot_token_sealed FROM slack_installations WHERE team_id = ?)
    WHERE team_id = ?
  `,
  )
    .bind(teamB, teamA)
    .run();
  await expect(store.botToken(teamA)).rejects.toBeInstanceOf(ValidationError);
  expect(await store.botToken(teamB)).toBe(tokenB);
  await store.remove(teamA);
  expect(await store.botToken(teamB)).toBe(tokenB);
});

it("lets only one organization claim a team during concurrent links", async () => {
  const team = workspaceId.parse("T_race");
  const first = install(team, orgId.parse("org-race-a"), "xoxb-fixture-first");
  const second = install(team, orgId.parse("org-race-b"), "xoxb-fixture-second");
  const [a, b] = await Promise.allSettled([store.link(first, 10), store.link(second, 10)]);
  const [winner, loser] = a.status === "fulfilled" ? [first, b] : [second, a];
  expect(loser.status).toBe("rejected");
  expect(loser).toHaveProperty("reason", new InstallationConflictError());
  expect(await store.find(team)).toEqual({ orgId: winner.orgId, botUserId, installedAt: 10 });
  expect(await store.botToken(team)).toBe(winner.botToken);
});

it("claims a welcome once through concurrent callbacks and reinstalls, until released", async () => {
  const team = workspaceId.parse("T_welcome");
  const original = install(team, orgId.parse("org-link"));
  expect(await store.claimWelcome(team, 10)).toBe(false);
  await store.link(original, 10);

  const claims = await Promise.all([store.claimWelcome(team, 10), store.claimWelcome(team, 11)]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  const claimedAt = claims[0] ? 10 : 11;
  await store.link({ ...original, botToken: "xoxb-fixture-reinstall" }, 20);
  expect(await store.claimWelcome(team, 20)).toBe(false);

  await store.releaseWelcome(team, claimedAt);
  expect(await store.claimWelcome(team, 21)).toBe(true);
  await store.releaseWelcome(team, claimedAt);
  expect(await store.claimWelcome(team, 22)).toBe(false);

  await store.remove(team, 30);
  await store.link(original, 40);
  expect(await store.claimWelcome(team, 40)).toBe(true);
});
