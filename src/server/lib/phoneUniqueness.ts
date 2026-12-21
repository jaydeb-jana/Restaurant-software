import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { teamInvitations, users } from '../../db/schema.ts';
import { canonicalPhoneKey } from '../../lib/phone-utils.ts';

export interface DuplicatePhoneMatch {
  duplicate: boolean;
  source?: 'user' | 'invite';
  matchedUserId?: number;
  matchedInviteId?: number;
}

export async function findDuplicatePhoneAccount(
  rawPhone: string,
  options?: { excludeUserId?: number; excludeInviteId?: number }
): Promise<DuplicatePhoneMatch> {
  const targetKey = canonicalPhoneKey(rawPhone);
  if (!targetKey) {
    return { duplicate: false };
  }

  const tailDigits = targetKey.slice(-Math.min(10, targetKey.length));

  const userCandidates = await db
    .select({
      id: users.id,
      phone: users.phone,
    })
    .from(users)
    .where(
      sql`regexp_replace(COALESCE(${users.phone}, ''), '[^0-9]', '', 'g') LIKE ${'%' + tailDigits}`
    )
    .limit(50);

  for (const row of userCandidates) {
    if (options?.excludeUserId && row.id === options.excludeUserId) continue;
    if (canonicalPhoneKey(row.phone) === targetKey) {
      return {
        duplicate: true,
        source: 'user',
        matchedUserId: row.id,
      };
    }
  }

  const pendingInvites = await db
    .select({
      id: teamInvitations.id,
      phone: teamInvitations.phone,
      expiresAt: teamInvitations.expiresAt,
    })
    .from(teamInvitations)
    .where(eq(teamInvitations.status, 'pending'));

  const now = Date.now();
  for (const inv of pendingInvites) {
    if (options?.excludeInviteId && inv.id === options.excludeInviteId) continue;
    if (new Date(inv.expiresAt).getTime() <= now) continue;
    if (canonicalPhoneKey(inv.phone) === targetKey) {
      return {
        duplicate: true,
        source: 'invite',
        matchedInviteId: inv.id,
      };
    }
  }

  return { duplicate: false };
}
