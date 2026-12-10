import type { Logger, MemberId } from "@carl/core";
import type { Agent } from "agents";
import { isoWeek } from "./spend-summary.js";
import type { SpendBudget, weeklyUsage } from "./spend-summary.js";
import { alertText, weeklyReportText } from "./spend-text.js";
import { errorCode } from "./wiring/config.js";

const thresholds = [50, 80, 100] as const;

interface SpendNoticeDeps {
  readonly sql: Agent<Env>["sql"];
  readonly logger: Logger;
  readonly budget: (now: number) => Promise<SpendBudget | undefined>;
  readonly report: (now: number) => Promise<ReturnType<typeof weeklyUsage>>;
  readonly admins: () => Promise<readonly MemberId[]>;
  readonly send: (member: MemberId, text: string) => Promise<void>;
}

function crossed(budget: SpendBudget, refused: boolean): number[] {
  const base = BigInt(budget.kind === "cap" ? budget.cap : budget.base);
  const used = BigInt(budget.used) * 100n;
  return thresholds.filter(
    (threshold) =>
      (refused && threshold === 100) || (base > 0n && used >= base * BigInt(threshold)),
  );
}

/** Spend alerts and weekly reports to admins. Each one is claimed before it is sent. */
export class SpendNotices {
  private tail = Promise.resolve();

  constructor(private readonly deps: SpendNoticeDeps) {
    deps.sql`CREATE TABLE IF NOT EXISTS spend_alerts (
      period TEXT NOT NULL,
      threshold INTEGER NOT NULL,
      sent_at INTEGER NOT NULL,
      PRIMARY KEY (period, threshold)
    )`;
  }

  /** At most once per (period, threshold), even across retries and restarts. */
  private claim(period: string, threshold: number, now: number): boolean {
    return (
      this.deps.sql`INSERT INTO spend_alerts (period, threshold, sent_at)
        VALUES (${period}, ${threshold}, ${now}) ON CONFLICT DO NOTHING RETURNING period`.length ===
      1
    );
  }

  /** Runs after a settle or a refused reservation, in order. Never throws. */
  checkThresholds(now: number, refused = false): Promise<void> {
    return this.serial(() => this.sendThresholdAlert(now, refused));
  }

  /** Tells admins about the plan, at most once per ISO week. Never throws. */
  planNudge(now: number, text: string): Promise<void> {
    return this.serial(async () => {
      try {
        if (this.claim(`plan-nudge:${isoWeek(now)}`, 0, now)) await this.notify(text);
      } catch (error) {
        this.deps.logger.warn("plan.nudge.failed", { code: errorCode(error) });
      }
    });
  }

  weeklyReport(now: number): Promise<void> {
    return this.serial(() => this.sendWeeklyReport(now));
  }

  private serial(task: () => Promise<void>) {
    this.tail = this.tail.then(task);
    return this.tail;
  }

  private async sendThresholdAlert(now: number, refused: boolean) {
    try {
      const budget = await this.deps.budget(now);
      if (!budget) return;
      const claimed = crossed(budget, refused).filter((threshold) =>
        this.claim(budget.period, threshold, now),
      );
      const highest = claimed.at(-1);
      if (highest !== undefined) await this.notify(alertText(budget, highest));
    } catch (error) {
      this.deps.logger.warn("spend.alert.failed", { code: errorCode(error) });
    }
  }

  private async sendWeeklyReport(now: number) {
    try {
      const report = await this.deps.report(now);
      if (report.week.total === 0 || !this.claim(`weekly:${isoWeek(now)}`, 0, now)) return;
      await this.notify(weeklyReportText(report, await this.deps.budget(now)));
    } catch (error) {
      this.deps.logger.warn("spend.report.failed", { code: errorCode(error) });
    }
  }

  private async notify(text: string) {
    const admins = await this.deps.admins();
    if (!admins.length) this.deps.logger.warn("spend.notice.no_admins", {});
    for (const admin of admins) {
      try {
        await this.deps.send(admin, text);
      } catch (error) {
        this.deps.logger.warn("spend.notice.dm_failed", { code: errorCode(error) });
      }
    }
  }
}
