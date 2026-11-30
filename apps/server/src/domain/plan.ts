// Plan lifecycle: draft → approved → in_cart → ordered → rated.
// "ordered" is detected from the store's order history, never reported by hand.

import { DomainError } from './errors.ts';
import { partitionLines } from './gluten-policy.ts';
import type { HouseholdConfig, OrderSnapshot, Plan, PlanStatus } from './types.ts';

const allowedTransitions: Record<PlanStatus, readonly PlanStatus[]> = {
  draft: ['approved'],
  approved: ['draft', 'in_cart'], // back to draft if we want more changes
  in_cart: ['ordered'],
  ordered: ['rated'],
  rated: [],
};

export function canTransition(from: PlanStatus, to: PlanStatus): boolean {
  return allowedTransitions[from].includes(to);
}

function assertTransition(plan: Plan, to: PlanStatus): void {
  if (!canTransition(plan.status, to)) {
    throw new DomainError('invalid-transition', `Plan ${plan.id} cannot go from ${plan.status} to ${to}`);
  }
}

export function assertEditable(plan: Plan): void {
  if (plan.status !== 'draft') {
    throw new DomainError('invalid-transition', `Plan ${plan.id} is ${plan.status}; only drafts can change`);
  }
}

export function approve(
  plan: Plan,
  approvedKeys: ReadonlySet<string>,
  config: Pick<HouseholdConfig, 'gluten'>,
  memberId: string,
  at: string,
): Plan {
  assertTransition(plan, 'approved');
  const { blocked } = partitionLines(plan.lines, approvedKeys, config);
  if (blocked.length > 0) {
    throw new DomainError(
      'gluten-blocked',
      `${blocked.length} product(s) are not approved as gluten-safe yet`,
      blocked.map((b) => ({ productNumber: b.line.product.productNumber, name: b.line.product.name, reason: b.reason })),
    );
  }
  return { ...plan, status: 'approved', approvedAt: at, approvedBy: memberId };
}

export function reopen(plan: Plan): Plan {
  assertTransition(plan, 'draft');
  const { approvedAt: _a, approvedBy: _b, ...rest } = plan;
  return { ...rest, status: 'draft' };
}

export function markInCart(plan: Plan, at: string): Plan {
  assertTransition(plan, 'in_cart');
  return { ...plan, status: 'in_cart', cartFilledAt: at };
}

export function markOrdered(plan: Plan, order: OrderSnapshot): Plan {
  assertTransition(plan, 'ordered');
  return { ...plan, status: 'ordered', orderNumber: order.orderNumber };
}

export function markRated(plan: Plan): Plan {
  if (plan.status === 'rated') return plan;
  assertTransition(plan, 'rated');
  return { ...plan, status: 'rated' };
}
