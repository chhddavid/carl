import type { HostedAccess } from "@carl/billing";
import { memberId, workspaceId } from "@carl/core";
import type { Logger, MemberId, ModelProvider, ModelSpec, OrgId, WorkspaceId } from "@carl/core";
import { MAX_HOME_FACTS, modelOptionValue } from "@carl/slack";
import type { HomeState, KeyProvider } from "@carl/slack";
import { z } from "zod";
import type { McpCrypto } from "./mcp/crypto.js";
import { modelChoices, sameModel } from "./model-choices.js";
import { errorCode } from "./wiring/config.js";
import type { WorkspaceMemory } from "./workspace-memory.js";
import { keyProvider, modelKeyInput, workspaceInstructionsInput } from "./workspace-settings.js";
import type { WorkspaceSettings } from "./workspace-settings.js";

const providers = keyProvider.options;

// WorkspaceAgent RPC arguments. Callers check that the actor is an admin before changes.
export const homeRequest = z.object({ workspaceId, memberId });
export const modelChange = z.object({
  workspaceId,
  setBy: memberId,
  /** A model select option value, `provider:id`. */
  value: z.string().min(1).max(250),
});
export const modelKeyChange = z.object({
  workspaceId,
  setBy: memberId,
  input: modelKeyInput,
});
export const memoryDeletion = z.object({
  workspaceId,
  deletedBy: memberId,
  channelId: z.string().min(1).max(32),
  id: z.int().positive(),
});

export const instructionsChange = z.object({
  workspaceId,
  setBy: memberId,
  text: workspaceInstructionsInput,
});

export const aiModeChange = z.object({
  workspaceId,
  setBy: memberId,
  mode: z.enum(["credits", "own"]),
});

type ModelKeys = Partial<Record<KeyProvider, string>>;
type Connections = HomeState["connections"]["mcp"];

interface HomeServices {
  readonly workspace: WorkspaceId;
  readonly hosted: boolean;
  /** MODEL_PROVIDER and MODEL_ID. */
  readonly configuredModel: ModelSpec;
  /** Which providers have a key in the environment. Never the keys themselves. */
  readonly environmentKeys: Readonly<Record<ModelProvider, boolean>>;
  readonly settings: WorkspaceSettings;
  /** From MCP_TOKEN_ENCRYPTION_KEY. Without it, keys cannot be saved from Slack. */
  readonly crypto: McpCrypto | undefined;
  readonly memory: WorkspaceMemory;
  readonly connections: (org: OrgId | undefined, member: MemberId, admin: boolean) => Connections;
  readonly github: boolean;
  readonly currentOrg: () => Promise<OrgId | undefined>;
  /** Hosted only: the organization's own-key switch. */
  readonly access?: HostedAccess | undefined;
  /** Hosted only: coding server jobs a day on the workspace's own key. */
  readonly sandboxDailyCap?: number | undefined;
  readonly logger: Logger;
}

export type AiModeResult =
  { readonly kind: "saved" } | { readonly kind: "no_key" } | { readonly kind: "unavailable" };

const purpose = (provider: KeyProvider) => `model-key:${provider}`;

/** App Home settings for one workspace: default model, model keys and the state Home shows. */
export class WorkspaceHome {
  constructor(private readonly services: HomeServices) {}

  /** A key an admin saved in App Home. Hosted workspaces use it only on their own key. */
  private stored(provider: KeyProvider) {
    const { crypto, settings } = this.services;
    return crypto !== undefined && settings.sealedKey(provider) !== undefined;
  }

  private keyStatus(provider: KeyProvider) {
    if (this.stored(provider)) return "stored" as const;
    // Hosted environment keys are Carl's own, never shown as the workspace's.
    if (this.services.hosted) return "unset" as const;
    return this.services.environmentKeys[provider] ? ("environment" as const) : ("unset" as const);
  }

  private hasKey(provider: ModelProvider, ownKey: boolean) {
    const saved = keyProvider.safeParse(provider);
    if (this.services.hosted && !ownKey) return this.services.environmentKeys[provider];
    if (saved.success) return this.keyStatus(saved.data) !== "unset";
    return !this.services.hosted && this.services.environmentKeys[provider];
  }

  private choices(ownKey: boolean) {
    const hostedCredits = this.services.hosted && !ownKey;
    return modelChoices(hostedCredits, (provider) => this.hasKey(provider, ownKey));
  }

  private model(ownKey: boolean): {
    current: ModelSpec;
    source: "workspace" | "environment" | "default";
  } {
    const options = this.choices(ownKey);
    const chosen = this.services.settings.model();
    // A choice whose key was removed falls back to configuration.
    if (chosen && options.some((spec) => sameModel(spec, chosen))) {
      return { current: chosen, source: "workspace" };
    }
    // Carl's configured model needs Carl's keys, so a workspace on its own key gets the first
    // model its keys can run.
    const [first] = options;
    if (ownKey && first) return { current: first, source: "default" };
    return { current: this.services.configuredModel, source: "environment" };
  }

  private async isOwnKey(org: OrgId | undefined) {
    const { access } = this.services;
    return org !== undefined && access !== undefined && (await access.ownKey(org));
  }

  /** Whether any of the three providers has a saved key. */
  hasStoredKey() {
    return keyProvider.options.some((provider) => this.stored(provider));
  }

  /**
   * For thread wiring only: the model to use, saved keys decrypted, whether the workspace is on
   * its own key, and the workspace instructions. Keys are decrypted only for self-host and for a
   * hosted workspace on its own key; in credits mode they stay sealed.
   */
  async threadModel(): Promise<{
    model: ModelSpec | undefined;
    keys: ModelKeys;
    ownKey: boolean;
    instructions: string | undefined;
  }> {
    const { crypto, settings, workspace, logger, hosted } = this.services;
    const ownKey = hosted && (await this.isOwnKey(await this.services.currentOrg()));
    const keys: ModelKeys = {};
    for (const provider of hosted && !ownKey ? [] : providers) {
      const sealed = settings.sealedKey(provider);
      if (!crypto || sealed === undefined || !this.stored(provider)) continue;
      try {
        keys[provider] = await crypto.open(workspace, provider, purpose(provider), sealed);
      } catch (error) {
        logger.warn("model_key.open_failed", { provider, code: errorCode(error) });
      }
    }
    const { current, source } = this.model(ownKey);
    const model = source === "environment" ? undefined : current;
    return { model, keys, ownKey, instructions: settings.instructions() };
  }

  async state(member: MemberId, isAdmin: boolean, spend: HomeState["spend"]): Promise<HomeState> {
    const { crypto, memory, connections, github, currentOrg, access, sandboxDailyCap } =
      this.services;
    const org = await currentOrg();
    const ownKey = await this.isOwnKey(org);
    return {
      isAdmin,
      model: { ...this.model(ownKey), options: isAdmin ? this.choices(ownKey) : [] },
      modelKeys: {
        storage: crypto !== undefined,
        providers: providers.map((provider) => ({
          provider,
          status: this.keyStatus(provider),
        })),
      },
      ...(access && sandboxDailyCap !== undefined
        ? { aiMode: { mode: ownKey ? ("own" as const) : ("credits" as const), sandboxDailyCap } }
        : {}),
      instructions: this.services.settings.instructions(),
      connections: { mcp: connections(org, member, isAdmin), github },
      spend,
      memory: memory.listAll(org, MAX_HOME_FACTS),
    };
  }

  async setModel({ value, setBy }: z.output<typeof modelChange>) {
    const ownKey = await this.isOwnKey(await this.services.currentOrg());
    const chosen = this.choices(ownKey).find((spec) => modelOptionValue(spec) === value);
    if (!chosen) return false;
    this.services.settings.setModel(chosen, setBy, Date.now());
    this.services.logger.info("settings.model_changed", {
      memberId: setBy,
      provider: chosen.provider,
    });
    return true;
  }

  async saveKey({ input, setBy }: z.output<typeof modelKeyChange>) {
    const { crypto, settings, workspace, logger } = this.services;
    if (!crypto) return false;
    const { provider, key } = input;
    const sealed = await crypto.seal(workspace, provider, purpose(provider), key);
    settings.setSealedKey(provider, sealed, setBy, Date.now());
    logger.info("settings.model_key_saved", { memberId: setBy, provider });
    return true;
  }

  instructions() {
    return this.services.settings.instructions();
  }

  /** Saves or clears the workspace instructions. Callers check the actor is an admin. */
  setInstructions({ text, setBy }: z.output<typeof instructionsChange>) {
    this.services.settings.setInstructions(text, setBy, Date.now());
    this.services.logger.info("settings.instructions_changed", {
      memberId: setBy,
      characters: text.length,
    });
  }

  /** Switches the organization between Carl's credits and its own key. Admins only. */
  async setAiMode({ mode, setBy }: z.output<typeof aiModeChange>): Promise<AiModeResult> {
    const { access, currentOrg, logger } = this.services;
    const org = await currentOrg();
    if (!access || !org) return { kind: "unavailable" };
    // Own-key mode with no key saved would leave the workspace unable to run anything.
    if (mode === "own" && !this.hasStoredKey()) return { kind: "no_key" };
    await access.setOwnKey(org, mode === "own", setBy, Date.now());
    logger.info("settings.ai_mode_changed", { memberId: setBy, mode });
    return { kind: "saved" };
  }

  async deleteFact({ channelId, id, deletedBy }: z.output<typeof memoryDeletion>) {
    const deleted = this.services.memory.deleteAsAdmin(
      await this.services.currentOrg(),
      channelId,
      id,
    );
    if (deleted) {
      this.services.logger.info("memory.deleted_by_admin", {
        memberId: deletedBy,
        channelId,
        factId: id,
      });
    }
    return deleted;
  }
}
