import type { AutoTopUps, SaveAutoTopUpResult } from "@carl/billing";
import { memberId, workspaceId } from "@carl/core";
import type { Logger, MemberId, OrgId } from "@carl/core";
import type { AutoTopUpHome } from "@carl/slack";
import { z } from "zod";

const dollars = z.string().max(16);

// WorkspaceAgent RPC argument. The interaction route checks that the actor is an admin.
export const autoTopUpChange = z.object({
  workspaceId,
  setBy: memberId,
  input: z.object({
    enabled: z.enum(["on", "off"]),
    threshold: dollars,
    amount: dollars,
    monthlyCap: dollars,
  }),
});

interface AutoTopUpServices {
  readonly store: AutoTopUps;
  readonly currentOrg: () => Promise<OrgId | undefined>;
  readonly dashboardUrl: string | undefined;
  readonly logger: Logger;
}

/** Hosted App Home auto top-up: the same D1 settings the web dashboard reads and writes. */
export class WorkspaceAutoTopUp {
  constructor(private readonly services: AutoTopUpServices) {}

  async home(now: number): Promise<AutoTopUpHome | undefined> {
    const org = await this.services.currentOrg();
    if (!org) return;
    const view = await this.services.store.view(org, now);
    return {
      enabled: view.enabled,
      threshold: view.threshold,
      amount: view.amount,
      monthlyCap: view.monthlyCap,
      chargedThisMonth: view.chargedThisMonth,
      stoppedReason: view.stoppedReason,
      card: view.card,
      dashboardUrl: this.services.dashboardUrl,
    };
  }

  async save(
    { setBy, input }: z.output<typeof autoTopUpChange>,
    now: number,
  ): Promise<SaveAutoTopUpResult | { readonly kind: "not_installed" }> {
    const org = await this.services.currentOrg();
    if (!org) return { kind: "not_installed" };
    // Slack sends no IP country. The saved card's billing country is still checked.
    const result = await this.services.store.save(
      org,
      input,
      { by: actor(setBy), ipCountry: null },
      now,
    );
    if (result.kind === "saved") {
      this.services.logger.info("billing.auto_top_up_saved", {
        memberId: setBy,
        enabled: result.view.enabled,
      });
    }
    return result;
  }
}

/** Consent records name a Slack member, apart from web user ids. */
function actor(member: MemberId) {
  return `slack:${member}`;
}
