import {
  ModelPriceUnavailableError,
  backgroundTaskId,
  isProviderBusy,
  microUsd,
  orgId,
  reservationId,
  taskId,
} from "@carl/core";
import type {
  Logger,
  MemberId,
  MicroUsd,
  ModelKeyProvider,
  ModelSpec,
  OrgId,
  ReservationId,
  SpendRequest,
  WorkspaceId,
} from "@carl/core";
import { quoteModelCost } from "@carl/metering";
import { generateText, Output } from "ai";
import { z } from "zod";
import { errorCode } from "./wiring/config.js";

interface BackgroundBilling {
  reserve(
    request: SpendRequest,
    org: OrgId | undefined,
    id: ReservationId,
    ownKey: boolean,
  ): Promise<{ kind: string }>;
  close(id: ReservationId, org: OrgId | undefined, actual: MicroUsd | undefined): Promise<void>;
}

interface ModelOptions {
  readonly storage: DurableObjectStorage;
  readonly billing: BackgroundBilling;
  readonly logger: Logger;
  readonly models: ModelKeyProvider;
  readonly spec: ModelSpec;
  readonly workspaceId: WorkspaceId;
  /** The operator kill-switch: while it is on, learning makes no model calls. */
  readonly paused?: () => boolean;
  /**
   * Hosted only. When the workspace runs on its own AI key, the model, keys and spec it chose:
   * learning then runs on that key and costs Carl's credits nothing. "no_key" means it is on its
   * own key without one saved, so learning waits. Undefined means Carl's keys and credits.
   */
  readonly ownKey?: () => Promise<
    { readonly models: ModelKeyProvider; readonly spec: ModelSpec } | "no_key" | undefined
  >;
}

const checkpoint = z.object({
  reservation: reservationId,
  org: orgId.nullable(),
  actual: z.int().nonnegative().nullable(),
});

export class KnowledgeModel {
  constructor(private readonly options: ModelOptions) {
    options.storage.sql.exec(`CREATE TABLE IF NOT EXISTS background_model_reservation (
      reservation TEXT PRIMARY KEY, org TEXT, actual INTEGER
    )`);
  }

  async recover() {
    const { storage, billing } = this.options;
    const rows = checkpoint
      .array()
      .parse(storage.sql.exec("SELECT * FROM background_model_reservation").toArray());
    for (const row of rows) {
      await billing.close(
        row.reservation,
        row.org ?? undefined,
        row.actual === null ? undefined : microUsd(row.actual),
      );
      storage.sql.exec(
        "DELETE FROM background_model_reservation WHERE reservation = ?",
        row.reservation,
      );
    }
  }

  async run<T>({
    batch,
    org,
    member,
    instructions,
    prompt,
    schema,
    apply,
  }: {
    batch: string;
    org: OrgId | undefined;
    member: MemberId;
    instructions: string;
    prompt: string;
    schema: z.ZodType<T>;
    apply: (value: T) => void;
  }) {
    const { storage, billing, workspaceId, logger } = this.options;
    if (this.options.paused?.()) {
      logger.info("knowledge.model.skipped", { workspaceId, code: "paused" });
      return false;
    }
    const own = await this.options.ownKey?.();
    if (own === "no_key") {
      logger.info("knowledge.model.skipped", { workspaceId, code: "no_key" });
      return false;
    }
    const models = own?.models ?? this.options.models;
    const spec = own?.spec ?? this.options.spec;
    const maxOutputTokens = 3_000;
    const inputTokensEstimate = new TextEncoder().encode(instructions + prompt).length + 5_000;
    const id = reservationId.parse(crypto.randomUUID());
    const requestId = taskId.parse(
      backgroundTaskId(`${workspaceId}:${org ?? "selfhost"}:${batch}`),
    );
    let cost: MicroUsd;
    try {
      cost = quoteModelCost(spec, { inputTokensEstimate, maxOutputTokens });
    } catch (error) {
      if (!(error instanceof ModelPriceUnavailableError)) throw error;
      logger.warn("knowledge.model.skipped", { workspaceId, code: error.code });
      return false;
    }
    storage.sql.exec(
      "INSERT INTO background_model_reservation (reservation, org) VALUES (?, ?)",
      id,
      org ?? null,
    );
    try {
      const result = await billing.reserve(
        { workspaceId, memberId: member, taskId: requestId, kind: "model", maxCost: cost },
        org,
        id,
        own !== undefined,
      );
      if (result.kind !== "reserved") {
        storage.sql.exec("DELETE FROM background_model_reservation WHERE reservation = ?", id);
        logger.info("knowledge.model.skipped", { workspaceId, code: result.kind });
        return false;
      }
      const { model } = await models.resolve(workspaceId, spec);
      const response = await generateText({
        model,
        instructions,
        prompt,
        maxOutputTokens,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(90_000),
        output: Output.object({ schema }),
      });
      // Record the completed call's cost first, so a failure to apply its output still charges it.
      storage.sql.exec(
        "UPDATE background_model_reservation SET actual = ? WHERE reservation = ?",
        quoteModelCost(spec, { usage: response.usage }),
        id,
      );
      const value = schema.parse(response.output);
      storage.transactionSync(() => {
        apply(value);
      });
      return true;
    } catch (error) {
      logger.warn("knowledge.model.failed", { workspaceId, code: errorCode(error) });
      // Learning never competes with members' tasks for a busy provider: the tick backs off.
      if (isProviderBusy(error)) throw error;
      return false;
    } finally {
      await this.recover();
    }
  }
}
