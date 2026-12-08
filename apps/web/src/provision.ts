import { ValidationError } from "@carl/core";
import { member, organization, orgs, user } from "@carl/db";
import type { createDb } from "@carl/db";
import { eq } from "drizzle-orm";
import { z } from "zod";

const name = z.object({ name: z.string() });

export async function provisionPersonalOrg(
  db: ReturnType<typeof createDb>,
  userId: string,
  now: number,
): Promise<string> {
  const id = `personal-${userId}`;
  const row = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.id, id))
    .get();
  if (row) return id;

  const owner = name.safeParse(
    await db.select({ name: user.name }).from(user).where(eq(user.id, userId)).get(),
  );
  if (!owner.success) throw new ValidationError("Organization owner was not found");

  const ownerName = owner.data.name.trim();
  // A D1 batch makes concurrent first sign-ins safe and leaves no partial organization.
  await db.batch([
    db
      .insert(organization)
      .values({
        id,
        slug: id,
        name: ownerName ? `${ownerName}'s team` : "My team",
        createdAt: new Date(now),
      })
      .onConflictDoNothing({ target: organization.id }),
    db
      .insert(member)
      .values({
        id,
        userId,
        organizationId: id,
        role: "owner",
        createdAt: new Date(now),
      })
      .onConflictDoNothing({ target: member.id }),
    db.insert(orgs).values({ id, createdAt: now }).onConflictDoNothing(),
  ]);
  return id;
}
