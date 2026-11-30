// The one rule that matters most: nothing reaches the cart unless a person
// in the household approved that exact product number, and the store does
// not say it contains (or may contain) gluten.
//
// This is code, not prompt. Claude can suggest products; it cannot approve them.

import type { HouseholdConfig, PlanLine, ProductInfo, ProductRef } from './types.ts';

export type GlutenBlockReason = 'not-approved' | 'may-contain' | 'contains';

export type GlutenVerdict = { ok: true } | { ok: false; reason: GlutenBlockReason };

export const productKey = (p: ProductRef): string => `${p.store}:${p.productNumber}`;

export function checkProduct(
  product: ProductInfo,
  approved: ReadonlySet<string>,
  config: Pick<HouseholdConfig, 'gluten'>,
): GlutenVerdict {
  // A label saying "contains" wins over a human approval: the product may have
  // changed recipe since it was approved.
  if (product.glutenLabel === 'contains') return { ok: false, reason: 'contains' };
  if (config.gluten.blockMayContain && product.glutenLabel === 'may-contain') {
    return { ok: false, reason: 'may-contain' };
  }
  if (!approved.has(productKey(product))) return { ok: false, reason: 'not-approved' };
  return { ok: true };
}

export type BlockedLine = { line: PlanLine; reason: GlutenBlockReason };

export function partitionLines(
  lines: readonly PlanLine[],
  approved: ReadonlySet<string>,
  config: Pick<HouseholdConfig, 'gluten'>,
): { allowed: PlanLine[]; blocked: BlockedLine[] } {
  const allowed: PlanLine[] = [];
  const blocked: BlockedLine[] = [];
  for (const line of lines) {
    const verdict = checkProduct(line.product, approved, config);
    if (verdict.ok) allowed.push(line);
    else blocked.push({ line, reason: verdict.reason });
  }
  return { allowed, blocked };
}
