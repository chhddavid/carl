import { memberId, microUsd } from "@carl/core";
import type { AnyHomeTabBlock } from "slack-web-api-client";
import { expect, it } from "vitest";
import { autoTopUpModal } from "./auto-top-up.js";
import { HOME_ACTIONS } from "./ids.js";
import { memorySection } from "./memory.js";
import { defaultLimitModal, memberLimitModal, modelKeyModal } from "./modals.js";
import { homeSections } from "./sections.js";
import type { HomeState } from "./types.js";
import { HOME_BLOCK_LIMIT, homeView } from "./view.js";

const mascot = "https://carl.example.test/brand/carl.png";
const sonnet = { provider: "anthropic", id: "claude-sonnet-5-5" } as const;
const haiku = { provider: "anthropic", id: "claude-haiku-5-5" } as const;

function state(overrides: Partial<HomeState> = {}): HomeState {
  return {
    isAdmin: true,
    model: { current: sonnet, source: "environment", options: [sonnet, haiku] },
    modelKeys: {
      storage: true,
      providers: [
        { provider: "anthropic", status: "stored" },
        { provider: "openrouter", status: "unset" },
      ],
    },
    connections: { mcp: [{ name: "Linear <ops>", status: "active" }], github: true },
    spend: {
      member: {
        spent: microUsd(1_250_000),
        limit: microUsd(5_000_000),
        remaining: microUsd(3_750_000),
      },
      workspace: {
        month: { total: microUsd(9_000_000) },
        budget: { kind: "cap", cap: microUsd(100_000_000), used: microUsd(9_000_000) },
        defaultLimit: { setting: { kind: "inherit" }, effective: microUsd(5_000_000) },
        overrides: [{ memberId: memberId.parse("U_ALICE"), limit: microUsd(12_500_000) }],
      },
    },
    memory: {
      facts: [{ id: 7, channelId: "C123", text: "Deploys <!channel> & friends on *Fridays*" }],
      total: 1,
    },
    ...overrides,
  };
}

const view = (home: HomeState) => homeView(homeSections(home, mascot));
const json = (blocks: readonly AnyHomeTabBlock[]) => JSON.stringify(blocks);
const headers = (blocks: readonly AnyHomeTabBlock[]) =>
  blocks.flatMap((block) => (block.type === "header" ? [block.text.text] : []));

/** Every interactive element in a view: action blocks, inputs and accessory controls. */
function controls(blocks: readonly AnyHomeTabBlock[]) {
  return blocks.flatMap((block) => {
    if (block.type === "actions" || block.type === "input") return [block.type];
    if (block.type === "section" && block.accessory && block.accessory.type !== "image") {
      return [block.accessory.type];
    }
    return [];
  });
}

it("starts with the unchanged intro and lists every settings section for admins", () => {
  const { type, blocks } = view(state());
  expect(type).toBe("home");
  expect(blocks.slice(0, 2)).toMatchObject([
    { type: "header", text: { text: "Hey, I’m Carl" } },
    { type: "section", accessory: { type: "image", image_url: mascot } },
  ]);
  expect(headers(blocks)).toEqual([
    "Hey, I’m Carl",
    "Model",
    "Model keys",
    "Connections",
    "Spend",
    "Channel memory",
  ]);
  expect(controls(blocks)).toEqual(["static_select", "button", "button", "actions", "button"]);
  const text = json(blocks);
  // Auto top-up is hosted only, so a self-hosted view has none of its actions,
  // and the channel picker appears only when channel learning is on.
  for (const id of Object.values(HOME_ACTIONS)) {
    if (id.startsWith("home:auto-top-up:") || id === HOME_ACTIONS.learningChannels) {
      expect(text).not.toContain(id);
    } else expect(text).toContain(id);
  }
  expect(text).toContain("Saved in Slack");
  expect(text).toContain("Replace key");
  expect(text).toContain("<@U_ALICE> $12.50");
  expect(text).toContain("Monthly cap: $9.00 of $100.00 (9%).");
  expect(text).toContain('"value":"C123:7"');
  expect(text).toContain('"confirm":{');
});

it("shows admins the channel learning picker with their current choice", () => {
  const learning = { ideas: true, channels: ["C123", "C456"] };
  const { blocks } = homeView(homeSections(state(), mascot, learning));
  expect(headers(blocks)).toContain("Channel learning");
  const text = json(blocks);
  expect(text).toContain(`"action_id":"${HOME_ACTIONS.learningChannels}"`);
  expect(text).toContain('"initial_conversations":["C123","C456"]');
  expect(text).toContain('"include":["public"]');

  const member = homeView(homeSections(state({ isAdmin: false }), mascot, learning));
  expect(json(member.blocks)).not.toContain(HOME_ACTIONS.learningChannels);
});

it("gives members a read-only view without workspace spend", () => {
  const member = state({
    isAdmin: false,
    model: { current: sonnet, source: "workspace", options: [] },
    spend: { ...state().spend, workspace: undefined },
  });
  const { blocks } = view(member);
  expect(controls(blocks)).toEqual([]);
  const text = json(blocks);
  expect(text).not.toContain("home:");
  expect(text).not.toContain("Workspace this month");
  expect(text).not.toContain("MCP_TOKEN_ENCRYPTION_KEY");
  expect(text).toContain("Your spend this month:* $1.25");
  expect(text).toContain("Remaining:* $3.75");
  expect(text).toContain("Chosen by a workspace admin");
});

it("leaves out model keys for hosted workspaces", () => {
  const { blocks } = view(state({ modelKeys: undefined }));
  expect(headers(blocks)).not.toContain("Model keys");
  expect(json(blocks)).not.toContain(HOME_ACTIONS.openKey);
});

it("tells admins how to enable key storage and never offers to save a key without it", () => {
  const keys = { storage: false, providers: state().modelKeys?.providers ?? [] };
  const text = json(view(state({ modelKeys: keys })).blocks);
  expect(text).toContain("Set `MCP_TOKEN_ENCRYPTION_KEY` to store model keys from Slack.");
  expect(text).not.toContain(HOME_ACTIONS.openKey);
});

it("escapes member and model text", () => {
  const text = json(view(state()).blocks);
  expect(text).toContain("Deploys &lt;!channel&gt; &amp; friends");
  expect(text).not.toContain("<!channel>");
  expect(text).toContain("Linear &lt;ops&gt;");
  expect(text).toContain("<#C123>");
});

it("trims the memory list first to stay within Slack's block limit", () => {
  const facts = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    channelId: "C123",
    text: "x".repeat(400),
  }));
  const full = memorySection({ facts, total: 45 }, true);
  expect(full).toHaveLength(23);
  expect(json(full)).toContain("Showing 20 of 45 facts.");
  expect(json(full)).toContain(`${"x".repeat(149)}…`);

  const trimmed = memorySection({ facts, total: 45 }, true, 8);
  expect(trimmed).toHaveLength(8);
  expect(json(trimmed)).toContain("Showing 5 of 45 facts.");

  const padding = Array.from({ length: 98 }, () => [{ type: "divider" as const }]);
  const { blocks } = homeView([...padding, full]);
  expect(blocks).toHaveLength(HOME_BLOCK_LIMIT);
});

it("lists no facts as an empty memory and an unconfigured MCP plainly", () => {
  const text = json(
    view(
      state({
        memory: { facts: [], total: 0 },
        connections: { mcp: undefined, github: false },
      }),
    ).blocks,
  );
  expect(text).toContain("No saved channel facts yet.");
  expect(text).toContain("*MCP:* not set up on this deployment.");
  expect(text).toContain("*GitHub:* not configured");
});

it("builds modals with the provider in private metadata and named inputs", () => {
  expect(modelKeyModal("openrouter")).toMatchObject({
    type: "modal",
    callback_id: "home:key:submit",
    private_metadata: "openrouter",
    blocks: [{ block_id: "key", element: { action_id: "key", max_length: 512 } }],
  });
  expect(memberLimitModal()).toMatchObject({
    callback_id: "home:limit:submit",
    blocks: [{ block_id: "member" }, { block_id: "amount" }],
  });
  expect(defaultLimitModal()).toMatchObject({
    callback_id: "home:default-limit:submit",
    blocks: [{ block_id: "amount" }],
  });
});

const autoTopUp = {
  enabled: true,
  threshold: microUsd(5_000_000),
  amount: microUsd(25_000_000),
  monthlyCap: microUsd(100_000_000),
  chargedThisMonth: microUsd(25_000_000),
  stoppedReason: null,
  card: { brand: "visa", last4: "4242" },
  dashboardUrl: "https://app.example.test/app#auto-top-up",
} as const;

it("shows hosted admins auto top-up with an edit button and a link to add credits", () => {
  const blocks = view(state({ autoTopUp })).blocks;
  expect(headers(blocks)).toContain("Auto top-up");
  const shown = json(blocks);
  expect(shown).toContain("When credits fall below $5, Carl adds $25, up to $100 a month.");
  expect(shown).toContain("*Saved card:* Visa ending 4242");
  expect(shown).toContain("*This month:* $25 of $100");
  expect(shown).toContain(HOME_ACTIONS.openAutoTopUp);
  expect(shown).toContain(HOME_ACTIONS.addCredits);
  expect(shown).toContain('"url":"https://app.example.test/app#auto-top-up"');

  const stopped = json(
    view(
      state({
        autoTopUp: {
          ...autoTopUp,
          enabled: false,
          stoppedReason: "needs_authentication",
          card: undefined,
          dashboardUrl: undefined,
        },
      }),
    ).blocks,
  );
  expect(stopped).toContain("*Status:* off.");
  expect(stopped).toContain("Turned off because your bank asked to confirm the payment.");
  expect(stopped).toContain("none yet. Buy a credit pack once to save one.");
  expect(stopped).not.toContain('"url"');

  const member = view(state({ isAdmin: false, autoTopUp })).blocks;
  expect(headers(member)).not.toContain("Auto top-up");
});

it("prefills the auto top-up modal with whole dollars and the current switch", () => {
  const modal = autoTopUpModal({ ...autoTopUp, enabled: false });
  expect(modal.callback_id).toBe("home:auto-top-up:submit");
  const shown = JSON.stringify(modal.blocks);
  expect(shown).toContain('"initial_value":"5"');
  expect(shown).toContain('"initial_value":"25"');
  expect(shown).toContain('"initial_value":"100"');
  expect(shown).toContain(
    '"initial_option":{"text":{"type":"plain_text","text":"Off"},"value":"off"}',
  );
});
