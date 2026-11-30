// MVP identity: one long random bearer token per member, stored as a sha256 hash.
//
// Good enough for the web view (token in a private link) and for testing the MCP
// endpoint from Claude Code with a header. A claude.ai custom connector needs
// OAuth instead; that is the next adapter behind the same port (README, "Identity").

import { createHash } from 'node:crypto';
import type pg from 'pg';
import type { IdentityPort, Member } from '../../../ports/system.ts';

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const bearer = (header: string | undefined): string | undefined => {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  return m?.[1];
};

export function postgresTokenIdentity(pool: pg.Pool): IdentityPort {
  return {
    async memberFromAuthorizationHeader(header) {
      const token = bearer(header);
      if (!token) return undefined;
      const { rows } = await pool.query('select id, name, household_id from members where token_sha256 = $1', [sha256(token)]);
      const r = rows[0] as { id: string; name: string; household_id: string } | undefined;
      return r ? { id: r.id, name: r.name, householdId: r.household_id } : undefined;
    },
  };
}

/** For local development: MEMBERS='[{"id":"nikolaj","name":"Nikolaj","householdId":"home","token":"dev-token"}]' */
export function staticTokenIdentity(members: (Member & { token: string })[]): IdentityPort {
  const byHash = new Map(members.map((m) => [sha256(m.token), { id: m.id, name: m.name, householdId: m.householdId }]));
  return {
    async memberFromAuthorizationHeader(header) {
      const token = bearer(header);
      return token ? byHash.get(sha256(token)) : undefined;
    },
  };
}
