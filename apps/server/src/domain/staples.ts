// Staples are learned from order history: products that show up in most
// orders, at the quantity we usually buy.

import { productKey } from './gluten-policy.ts';
import type { OrderSnapshot, ProductRef } from './types.ts';

export type StapleSuggestion = ProductRef & {
  name: string;
  defaultQuantity: number;
  share: number; // share of orders the product appeared in, 0–1
};

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};

export function learnStaples(
  orders: readonly OrderSnapshot[],
  options: { lastN?: number; minShare?: number } = {},
): StapleSuggestion[] {
  const lastN = options.lastN ?? 6;
  const minShare = options.minShare ?? 0.5;
  const recent = [...orders].sort((a, b) => b.placedAt.localeCompare(a.placedAt)).slice(0, lastN);
  if (recent.length === 0) return [];

  const seen = new Map<string, { ref: ProductRef; name: string; quantities: number[] }>();
  for (const order of recent) {
    for (const line of order.lines) {
      const key = productKey(line);
      const entry = seen.get(key) ?? { ref: { store: line.store, productNumber: line.productNumber }, name: line.name, quantities: [] };
      entry.quantities.push(line.quantity);
      seen.set(key, entry);
    }
  }

  return [...seen.values()]
    .map((e) => ({
      ...e.ref,
      name: e.name,
      defaultQuantity: Math.max(1, Math.round(median(e.quantities))),
      share: Math.round((e.quantities.length / recent.length) * 100) / 100,
    }))
    .filter((s) => s.share >= minShare)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
}
