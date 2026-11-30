// Small driven ports that keep the core deterministic and testable.

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export type Member = { id: string; name: string; householdId: string };

/**
 * Who is calling. The MVP adapter checks a bearer token per member.
 * Before the MCP endpoint goes live as a claude.ai connector this needs a real
 * OAuth flow; see README, "Identity".
 */
export interface IdentityPort {
  memberFromAuthorizationHeader(header: string | undefined): Promise<Member | undefined>;
}

export const systemClock: Clock = { now: () => new Date() };

export const randomIds: IdGenerator = {
  next: (prefix) => `${prefix}_${crypto.randomUUID()}`,
};
