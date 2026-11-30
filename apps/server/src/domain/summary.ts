// The numbers at the top of the weekly plan.

import { partitionLines } from './gluten-policy.ts';
import type { HouseholdConfig, Layer, Plan, Recipe } from './types.ts';

export type PlanSummary = {
  totalDkk: number;
  perLayerDkk: Record<Layer, number>;
  dishes: number;
  daysCovered: number;
  products: number;
  store: Plan['store'];
  gluten: { approved: number; waiting: number };
  organicShare: number; // 0–1, by number of products
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function summarize(
  plan: Plan,
  recipes: readonly Recipe[],
  approvedKeys: ReadonlySet<string>,
  config: Pick<HouseholdConfig, 'eatersPerDinner' | 'gluten'>,
): PlanSummary {
  const perLayerDkk: Record<Layer, number> = { dinners: 0, staples: 0, extras: 0 };
  for (const line of plan.lines) {
    perLayerDkk[line.layer] += line.product.unitPriceDkk * line.quantity;
  }
  perLayerDkk.dinners = round2(perLayerDkk.dinners);
  perLayerDkk.staples = round2(perLayerDkk.staples);
  perLayerDkk.extras = round2(perLayerDkk.extras);

  const servings = plan.dishes.reduce((sum, d) => {
    const recipe = recipes.find((r) => r.dishId === d.dishId && r.version === d.recipeVersion);
    return sum + (recipe?.servings ?? 0);
  }, 0);

  const { allowed, blocked } = partitionLines(plan.lines, approvedKeys, config);
  const organic = plan.lines.filter((l) => l.product.organic).length;

  return {
    totalDkk: round2(perLayerDkk.dinners + perLayerDkk.staples + perLayerDkk.extras),
    perLayerDkk,
    dishes: plan.dishes.length,
    daysCovered: config.eatersPerDinner > 0 ? Math.floor(servings / config.eatersPerDinner) : 0,
    products: plan.lines.length,
    store: plan.store,
    gluten: { approved: allowed.length, waiting: blocked.length },
    organicShare: plan.lines.length === 0 ? 0 : round2(organic / plan.lines.length),
  };
}
