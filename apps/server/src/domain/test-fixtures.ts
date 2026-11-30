import type { HouseholdConfig, OrderSnapshot, Plan, PlanLine, ProductInfo } from './types.ts';
import { defaultHouseholdConfig } from './types.ts';

export const config: HouseholdConfig = { ...defaultHouseholdConfig, eatersPerDinner: 4 };

export function product(productNumber: string, overrides: Partial<ProductInfo> = {}): ProductInfo {
  return {
    store: 'nemlig',
    productNumber,
    name: `Product ${productNumber}`,
    unitPriceDkk: 10,
    organic: false,
    glutenLabel: 'unknown',
    ...overrides,
  };
}

export function line(p: ProductInfo, quantity = 1, layer: PlanLine['layer'] = 'dinners', dishId?: string): PlanLine {
  return dishId === undefined ? { product: p, quantity, layer } : { product: p, quantity, layer, dishId };
}

export function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 'plan-1',
    householdId: 'home',
    store: 'nemlig',
    weekStart: '2026-11-29',
    status: 'draft',
    dishes: [],
    lines: [],
    createdAt: '2026-11-29T18:00:00.000Z',
    ...overrides,
  };
}

export function order(orderNumber: string, placedAt: string, lines: OrderSnapshot['lines']): OrderSnapshot {
  return {
    store: 'nemlig',
    orderNumber,
    placedAt,
    totalDkk: lines.reduce((s, l) => s + l.lineTotalDkk, 0),
    lines,
  };
}
