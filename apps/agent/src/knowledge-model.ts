import {
  ModelPriceUnavailableError,
  backgroundTaskId,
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
    const { storage, billing, models, spec, workspaceId, logger } = this.options;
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
      return false;
    } finally {
      await this.recover();
    }
  }
}
