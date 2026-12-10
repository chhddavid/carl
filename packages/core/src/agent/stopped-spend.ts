import type { LanguageModelUsage } from "ai";
import type { BillingGate, DeferredStoppedCharge, Reservation, TokenCount } from "../billing.js";
import type { Logger } from "../log.js";
import type { ModelSpec, PriceQuote, StoppedUsageResolver } from "../model.js";
import { upstreamFields } from "./task-helpers.js";

const encoder = new TextEncoder();

/** The tokens a provider reported, when it reported both counts. */
export function tokenCount(usage: LanguageModelUsage | undefined): TokenCount | undefined {
  if (usage?.inputTokens === undefined || usage.outputTokens === undefined) return;
  return { input: usage.inputTokens, output: usage.outputTokens };
}

export interface StoppedBilling {
  readonly billing: BillingGate;
  readonly deferStoppedCharge: (charge: DeferredStoppedCharge) => Promise<void>;
  readonly quote: PriceQuote;
  readonly logger: Logger;
}

export class StoppedSpend {
  started = false;
  usage?: LanguageModelUsage;
  private outputBytes = 0;

  constructor(
    private readonly spec: ModelSpec,
    private readonly inputTokensEstimate: number,
    private readonly resolver?: StoppedUsageResolver,
  ) {}

  /** True once the model has streamed any text, so a failed step may have been billed. */
  get hasOutput() {
    return this.outputBytes > 0;
  }

  get include() {
    return { rawChunks: this.resolver !== undefined };
  }

  observe(part: { type: "raw"; rawValue: unknown } | { type: "text-delta"; text: string }) {
    if (part.type === "raw") this.resolver?.observe(part.rawValue);
    else this.outputBytes += encoder.encode(part.text).byteLength;
  }

  async settle(
    { id, request: { taskId } }: Reservation,
    outputCap: number,
    { billing, logger, quote, deferStoppedCharge }: StoppedBilling,
  ) {
    const { spec, inputTokensEstimate, usage } = this;
    const quoteUsage = (usage?: LanguageModelUsage) => {
      if (usage?.inputTokens === undefined || usage.outputTokens === undefined) return;
      try {
        return quote(spec, { usage });
      } catch (error) {
        logger.warn("model.usage_unpriced", { taskId, ...upstreamFields(error) });
      }
    };
    const complete = quoteUsage(usage);
    if (complete !== undefined) return billing.settle(id, complete, tokenCount(usage));

    const reported = await this.resolver?.resolve();
    if (reported && "usage" in reported) {
      const actual = quoteUsage(reported.usage);
      if (actual !== undefined) {
        if (reported.providerCostUsd !== undefined) {
          logger.info("billing.stop_reconciled", {
            providerCostUsd: reported.providerCostUsd,
            carlQuoteMicroUsd: actual,
          });
        }
        return billing.settle(id, actual, tokenCount(reported.usage));
      }
    }

    const maxOutputTokens = Math.min(outputCap, this.outputBytes);
    const fallback = quote(spec, { inputTokensEstimate, maxOutputTokens });
    if (reported && "reference" in reported) {
      return deferStoppedCharge({ reservationId: id, spec, fallback, ...reported });
    }
    logger.warn("billing.stop_estimated", { taskId });
    await billing.settle(id, fallback);
  }
}
