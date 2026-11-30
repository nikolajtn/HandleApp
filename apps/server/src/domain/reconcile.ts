// Linking what we planned to what we actually ordered, and learning from the difference.

import { productKey } from './gluten-policy.ts';
import type { OrderSnapshot, Plan, ProductRef } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The order that belongs to a plan: the first order placed after the cart was
 * filled, within `windowDays`. Orders already linked to another plan are skipped.
 */
export function matchOrder(
  plan: Plan,
  orders: readonly OrderSnapshot[],
  alreadyLinked: ReadonlySet<string>,
  windowDays = 7,
): OrderSnapshot | undefined {
  if (plan.status !== 'in_cart' || !plan.cartFilledAt) return undefined;
  const from = Date.parse(plan.cartFilledAt);
  const to = from + windowDays * DAY_MS;
  return orders
    .filter((o) => o.store === plan.store && !alreadyLinked.has(o.orderNumber))
    .filter((o) => {
      const t = Date.parse(o.placedAt);
      return t >= from && t <= to;
    })
    .sort((a, b) => a.placedAt.localeCompare(b.placedAt))[0];
}

export type PlanOrderDiff = {
  removed: ProductRef[]; // planned, not ordered
  added: ProductRef[]; // ordered, not planned
};

export function diffPlanAndOrder(plan: Plan, order: OrderSnapshot): PlanOrderDiff {
  const planned = new Map(plan.lines.map((l) => [productKey(l.product), l.product as ProductRef]));
  const ordered = new Map(order.lines.map((l) => [productKey(l), { store: l.store, productNumber: l.productNumber }]));
  return {
    removed: [...planned].filter(([k]) => !ordered.has(k)).map(([, p]) => ({ store: p.store, productNumber: p.productNumber })),
    added: [...ordered].filter(([k]) => !planned.has(k)).map(([, p]) => p),
  };
}
