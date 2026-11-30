// In-memory adapters: used by tests and by `npm run dev:memory` for quick UI work.

import {
  defaultHouseholdConfig,
  productKey,
  type ApprovedProduct,
  type Dish,
  type DishServing,
  type HouseholdConfig,
  type OrderSnapshot,
  type Plan,
  type ProductInfo,
  type ProductRef,
  type Rating,
  type Recipe,
} from '../../../domain/index.ts';
import type { Repositories } from '../../../ports/repositories.ts';
import type { Cart, CartLine, StorePort } from '../../../ports/store.ts';

export function createInMemoryRepositories(): Repositories {
  const configs = new Map<string, HouseholdConfig>();
  const catalog = new Map<string, ProductInfo>();
  const approved = new Map<string, Map<string, ApprovedProduct>>();
  const dishes = new Map<string, Dish & { householdId: string }>();
  const recipes = new Map<string, Recipe>();
  const servings: (DishServing & { householdId: string })[] = [];
  const plans = new Map<string, Plan>();
  const orders = new Map<string, OrderSnapshot>();
  const ratings: Rating[] = [];

  return {
    households: {
      async getConfig(id) {
        return configs.get(id) ?? defaultHouseholdConfig;
      },
      async saveConfig(id, config) {
        configs.set(id, config);
      },
    },
    catalog: {
      async upsert(products) {
        for (const p of products) catalog.set(productKey(p), p);
      },
      async get(refs: ProductRef[]) {
        return refs.flatMap((r) => {
          const p = catalog.get(productKey(r));
          return p ? [p] : [];
        });
      },
    },
    approved: {
      async listKeys(householdId) {
        return new Set(approved.get(householdId)?.keys() ?? []);
      },
      async add(householdId, products) {
        const m = approved.get(householdId) ?? new Map<string, ApprovedProduct>();
        for (const p of products) m.set(productKey(p), p);
        approved.set(householdId, m);
      },
    },
    dishes: {
      async findDish(householdId, dishId) {
        const d = dishes.get(dishId);
        return d && d.householdId === householdId ? { id: d.id, name: d.name, icon: d.icon } : undefined;
      },
      async listDishes(householdId) {
        return [...dishes.values()].filter((d) => d.householdId === householdId).map(({ householdId: _h, ...d }) => d);
      },
      async saveDish(householdId, dish) {
        dishes.set(dish.id, { ...dish, householdId });
      },
      async latestRecipe(dishId) {
        return [...recipes.values()].filter((r) => r.dishId === dishId).sort((a, b) => b.version - a.version)[0];
      },
      async getRecipes(keys) {
        return keys.flatMap((k) => {
          const r = recipes.get(`${k.dishId}@${k.version}`);
          return r ? [r] : [];
        });
      },
      async saveRecipe(recipe) {
        recipes.set(`${recipe.dishId}@${recipe.version}`, recipe);
      },
      async listServings(householdId) {
        return servings.filter((s) => s.householdId === householdId).map(({ dishId, weekStart }) => ({ dishId, weekStart }));
      },
      async addServings(householdId, list) {
        servings.push(...list.map((s) => ({ ...s, householdId })));
      },
    },
    plans: {
      async get(id) {
        return plans.get(id);
      },
      async latest(householdId) {
        return [...plans.values()].filter((p) => p.householdId === householdId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      },
      async list(householdId, limit) {
        return [...plans.values()]
          .filter((p) => p.householdId === householdId)
          .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
          .slice(0, limit);
      },
      async listByStatus(householdId, status) {
        return [...plans.values()].filter((p) => p.householdId === householdId && p.status === status);
      },
      async save(plan) {
        plans.set(plan.id, plan);
      },
    },
    orders: {
      async get(n) {
        return orders.get(n);
      },
      async list(limit) {
        return [...orders.values()].sort((a, b) => b.placedAt.localeCompare(a.placedAt)).slice(0, limit);
      },
      async linkedOrderNumbers(householdId) {
        return new Set(
          [...plans.values()].filter((p) => p.householdId === householdId && p.orderNumber).map((p) => p.orderNumber as string),
        );
      },
      async save(order) {
        orders.set(order.orderNumber, order);
      },
    },
    ratings: {
      async add(r) {
        ratings.push(r);
      },
      async forPlan(planId) {
        return ratings.filter((r) => r.target.planId === planId);
      },
      async averageDishScores(householdId) {
        const sums = new Map<string, { total: number; n: number }>();
        for (const r of ratings) {
          if (r.target.kind !== 'dish') continue;
          if (plans.get(r.target.planId)?.householdId !== householdId) continue;
          const s = sums.get(r.target.dishId) ?? { total: 0, n: 0 };
          s.total += r.score;
          s.n += 1;
          sums.set(r.target.dishId, s);
        }
        return new Map([...sums].map(([k, s]) => [k, Math.round((s.total / s.n) * 10) / 10]));
      },
    },
  };
}

/** A fake store for tests and local UI work. */
export class FakeStore implements StorePort {
  readonly store = 'nemlig' as const;
  products: ProductInfo[] = [];
  orders: OrderSnapshot[] = [];
  cart: CartLine[] = [];
  setCartCalls: CartLine[][] = [];

  async searchProducts(query: string, limit = 10): Promise<ProductInfo[]> {
    const q = query.toLowerCase();
    return this.products.filter((p) => p.name.toLowerCase().includes(q) || p.productNumber === query).slice(0, limit);
  }

  async getOrders(limit: number): Promise<OrderSnapshot[]> {
    return this.orders.slice(0, limit);
  }

  async getCart(): Promise<Cart> {
    return { lines: [], totalDkk: 0, feesDkk: 0 };
  }

  async setCartQuantities(lines: CartLine[]): Promise<void> {
    this.setCartCalls.push(lines);
    this.cart = lines;
  }
}
