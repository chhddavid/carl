import { SpendLimitError, addMicroUsd, microUsd } from "@carl/core";
import type { LedgerEntry, MemberId, MicroUsd, ReservationId, SpendKind } from "@carl/core";

export function monthlyPeriod(timestamp: number): { from: number; until: number } {
  const date = new Date(timestamp);
  date.setUTCDate(1);
  date.setUTCHours(0, 0, 0, 0);
  const from = date.getTime();
  date.setUTCMonth(date.getUTCMonth() + 1);
  return { from, until: date.getTime() };
}

export function checkLimits(input: {
  cap?: MicroUsd;
  memberLimit?: MicroUsd;
  spentThisPeriod: MicroUsd;
  memberSpent: MicroUsd;
  reservedOpen: MicroUsd;
  memberReservedOpen?: MicroUsd;
  request: MicroUsd;
}): void {
  const { cap, memberLimit, spentThisPeriod, memberSpent, reservedOpen, request } = input;
  if (
    cap !== undefined &&
    BigInt(spentThisPeriod) + BigInt(reservedOpen) + BigInt(request) > BigInt(cap)
  ) {
    throw new SpendLimitError("workspace");
  }
  if (
    memberLimit !== undefined &&
    BigInt(memberSpent) + BigInt(input.memberReservedOpen ?? reservedOpen) + BigInt(request) >
      BigInt(memberLimit)
  ) {
    throw new SpendLimitError("member");
  }
}

export function summarizeUsage(
  entries: Iterable<LedgerEntry>,
  period: { from: number; until: number },
) {
  let total = microUsd(0);
  const byMember = new Map<MemberId, MicroUsd>();
  const byKind = new Map<SpendKind, MicroUsd>();
  const seen = new Set<string>();
  for (const entry of entries) {
    if (
      entry.kind !== "settle" ||
      entry.createdAt < period.from ||
      entry.createdAt >= period.until ||
      seen.has(entry.idempotencyKey)
    )
      continue;

    seen.add(entry.idempotencyKey);
    total = addMicroUsd(total, entry.amount);
    byMember.set(
      entry.memberId,
      addMicroUsd(byMember.get(entry.memberId) ?? microUsd(0), entry.amount),
    );
    byKind.set(
      entry.spendKind,
      addMicroUsd(byKind.get(entry.spendKind) ?? microUsd(0), entry.amount),
    );
  }
  return { total, byMember, byKind };
}

export function summarizeOpenReservations(entries: Iterable<LedgerEntry>, memberId: MemberId) {
  const closed = new Set<ReservationId>();
  const reserves = new Map<ReservationId, { amount: MicroUsd; memberId: MemberId }>();
  for (const entry of entries) {
    if (entry.kind === "reserve") reserves.set(entry.reservationId, entry);
    if (entry.kind === "settle" || entry.kind === "release") closed.add(entry.reservationId);
  }

  let total = microUsd(0);
  let member = microUsd(0);
  for (const [id, entry] of reserves) {
    if (closed.has(id)) continue;
    total = addMicroUsd(total, entry.amount);
    if (entry.memberId === memberId) member = addMicroUsd(member, entry.amount);
  }
  return { total, member };
}
