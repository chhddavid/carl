import { memberId, workspaceId } from "@carl/core";
import type { Logger, MemberId, ModelProvider, ModelSpec, OrgId, WorkspaceId } from "@carl/core";
import { MAX_HOME_FACTS, modelOptionValue } from "@carl/slack";
import type { HomeState, KeyProvider } from "@carl/slack";
import { z } from "zod";
import type { McpCrypto } from "./mcp/crypto.js";
import { modelChoices, sameModel } from "./model-choices.js";
import { errorCode } from "./wiring/config.js";
import type { WorkspaceMemory } from "./workspace-memory.js";
import { keyProvider, modelKeyInput } from "./workspace-settings.js";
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
  readonly logger: Logger;
}

const purpose = (provider: KeyProvider) => `model-key:${provider}`;

/** App Home settings for one workspace: default model, model keys and the state Home shows. */
export class WorkspaceHome {
  constructor(private readonly services: HomeServices) {}

  /** Hosted workspaces always use Carl's own keys, so stored keys are never read there. */
  private stored(provider: KeyProvider) {
    const { hosted, crypto, settings } = this.services;
    return !hosted && crypto !== undefined && settings.sealedKey(provider) !== undefined;
  }

  private keyStatus(provider: KeyProvider) {
    if (this.stored(provider)) return "stored" as const;
    return this.services.environmentKeys[provider] ? ("environment" as const) : ("unset" as const);
  }

  private choices() {
    return modelChoices(this.services.hosted, (provider) => {
      const saved = keyProvider.safeParse(provider);
      return saved.success
        ? this.keyStatus(saved.data) !== "unset"
        : this.services.environmentKeys[provider];
    });
  }

  private model(): { current: ModelSpec; source: "workspace" | "environment" } {
    const chosen = this.services.settings.model();
    // A choice whose key was removed falls back to configuration.
    if (chosen && this.choices().some((spec) => sameModel(spec, chosen))) {
      return { current: chosen, source: "workspace" };
    }
    return { current: this.services.configuredModel, source: "environment" };
  }

  /** For thread wiring only: the admin's model choice, if any, and stored keys, decrypted. */
  async threadModel(): Promise<{ model: ModelSpec | undefined; keys: ModelKeys }> {
    const { crypto, settings, workspace, logger } = this.services;
    const keys: ModelKeys = {};
    for (const provider of providers) {
      const sealed = settings.sealedKey(provider);
      if (!crypto || sealed === undefined || !this.stored(provider)) continue;
      try {
        keys[provider] = await crypto.open(workspace, provider, purpose(provider), sealed);
      } catch (error) {
        logger.warn("model_key.open_failed", { provider, code: errorCode(error) });
      }
    }
    const { current, source } = this.model();
    return { model: source === "workspace" ? current : undefined, keys };
  }

  async state(member: MemberId, isAdmin: boolean, spend: HomeState["spend"]): Promise<HomeState> {
    const { hosted, crypto, memory, connections, github, currentOrg } = this.services;
    const org = await currentOrg();
    return {
      isAdmin,
      model: { ...this.model(), options: isAdmin ? this.choices() : [] },
      modelKeys: hosted
        ? undefined
        : {
            storage: crypto !== undefined,
            providers: providers.map((provider) => ({
              provider,
              status: this.keyStatus(provider),
            })),
          },
      connections: { mcp: connections(org, member, isAdmin), github },
      spend,
      memory: memory.listAll(org, MAX_HOME_FACTS),
    };
  }

  setModel({ value, setBy }: z.output<typeof modelChange>) {
    const chosen = this.choices().find((spec) => modelOptionValue(spec) === value);
    if (!chosen) return false;
    this.services.settings.setModel(chosen, setBy, Date.now());
    this.services.logger.info("settings.model_changed", {
      memberId: setBy,
      provider: chosen.provider,
    });
    return true;
  }

  async saveKey({ input, setBy }: z.output<typeof modelKeyChange>) {
    const { hosted, crypto, settings, workspace, logger } = this.services;
    if (hosted || !crypto) return false;
    const { provider, key } = input;
    const sealed = await crypto.seal(workspace, provider, purpose(provider), key);
    settings.setSealedKey(provider, sealed, setBy, Date.now());
    logger.info("settings.model_key_saved", { memberId: setBy, provider });
    return true;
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
