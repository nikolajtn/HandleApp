// Maps domain objects to the view models in @madplan/contracts.

import type { DishView, GlutenState, LineView, PlanView } from '@madplan/contracts';
import {
  checkProduct,
  summarize,
  type Dish,
  type HouseholdConfig,
  type Plan,
  type ProductInfo,
  type Recipe,
} from '../domain/index.ts';

export function glutenState(product: ProductInfo, approved: ReadonlySet<string>, config: HouseholdConfig): GlutenState {
  const verdict = checkProduct(product, approved, config);
  if (verdict.ok) return 'approved';
  return verdict.reason === 'not-approved' ? 'waiting' : 'blocked-by-label';
}

export function toPlanView(
  plan: Plan,
  dishes: readonly Dish[],
  recipes: readonly Recipe[],
  catalog: readonly ProductInfo[],
  approved: ReadonlySet<string>,
  config: HouseholdConfig,
  dishScores: ReadonlyMap<string, number> = new Map(),
): PlanView {
  const byNumber = new Map(catalog.map((p) => [`${p.store}:${p.productNumber}`, p]));

  const dishViews: DishView[] = plan.dishes.map((pd) => {
    const dish = dishes.find((d) => d.id === pd.dishId);
    const recipe = recipes.find((r) => r.dishId === pd.dishId && r.version === pd.recipeVersion);
    const score = dishScores.get(pd.dishId);
    return {
      id: pd.dishId,
      name: dish?.name ?? pd.dishId,
      icon: dish?.icon ?? 'other',
      recipeVersion: pd.recipeVersion,
      servings: recipe?.servings ?? 0,
      minutes: recipe?.minutes ?? 0,
      steps: recipe?.steps ?? [],
      ingredients: (recipe?.ingredients ?? []).map((i) => {
        const product = i.product ? byNumber.get(`${i.product.store}:${i.product.productNumber}`) : undefined;
        return {
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          ...(product
            ? { product: { productNumber: product.productNumber, name: product.name, gluten: glutenState(product, approved, config) } }
            : {}),
        };
      }),
      ...(score !== undefined ? { averageScore: score } : {}),
    };
  });

  const lines: LineView[] = plan.lines.map((l) => ({
    productNumber: l.product.productNumber,
    name: l.product.name,
    quantity: l.quantity,
    unitPriceDkk: l.product.unitPriceDkk,
    lineTotalDkk: Math.round(l.product.unitPriceDkk * l.quantity * 100) / 100,
    layer: l.layer,
    organic: l.product.organic,
    gluten: glutenState(l.product, approved, config),
    ...(l.dishId ? { dishId: l.dishId } : {}),
  }));

  return {
    id: plan.id,
    weekStart: plan.weekStart,
    status: plan.status,
    store: plan.store,
    summary: summarize(plan, recipes, approved, config),
    dishes: dishViews,
    lines,
  };
}
