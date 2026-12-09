import type { TaskReceipt } from "@carl/core";
import { receiptSummary } from "../receipt-lines.js";
import { divider, header, section } from "./blocks.js";
import type { HomeSection } from "./view.js";

/** The list shows this many, so it stays well inside Slack's block limit. */
export const MAX_HOME_RECEIPTS = 8;

/** Slack shows the time in the viewer's own zone; the text after `|` is only a fallback. */
function when(at: number): string {
  const fallback = new Date(at).toISOString().slice(0, 16).replace("T", " ");
  return `<!date^${String(Math.floor(at / 1000))}^{date_short_pretty} at {time}|${fallback} UTC>`;
}

export function receiptsSection(receipts: readonly TaskReceipt[]): HomeSection {
  const intro = section(
    "A receipt for every task you ask Carl to do. Only you see yours, and none is posted in a thread.",
  );
  if (receipts.length === 0) {
    return [divider, header("Your receipts"), intro, section("No receipts yet.")];
  }
  return [
    divider,
    header("Your receipts"),
    intro,
    ...receipts
      .slice(0, MAX_HOME_RECEIPTS)
      .map((receipt) => section(`*${when(receipt.at)}*\n${receiptSummary(receipt)}`)),
  ];
}
