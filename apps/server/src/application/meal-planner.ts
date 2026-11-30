// Use cases. Driving adapters (MCP tools, web API) call these and nothing else.

import type { ApprovalCandidateView, HistoryDetailView, HistoryItemView, PlanView } from '@madplan/contracts';
import {
  approve,
  assertEditable,
  checkDishCooldown,
  diffPlanAndOrder,
  DomainError,
  learnStaples,
  markInCart,
  markOrdered,
  markRated,
  matchOrder,
  partitionLines,
  productKey,
  reopen,
  type Dish,
  type DishIcon,
  type Layer,
  type Plan,
  type PlanLine,
  type ProductInfo,
  type ProductRef,
  type RatingTarget,
  type Recipe,
} from '../domain/index.ts';
import type { Repositories } from '../ports/repositories.ts';
import type { StorePort } from '../ports/store.ts';
import type { Clock, IdGenerator, Member } from '../ports/system.ts';
import { toPlanView } from './views.ts';

export type Deps = {
  repos: Repositories;
  store: StorePort;
  clock: Clock;
  ids: IdGenerator;
};

export type QuantityInput = { productNumber: string; quantity: number };

export type DishInput = {
  /** Reuse an existing dish (from get_dish_history). Omit for a new dish. */
  dishId?: string;
  name: string;
  icon: DishIcon;
  recipe: {
    servings: number;
    minutes: number;
    steps: string[];
    ingredients: { name: string; quantity: number; unit: string; productNumber?: string; buyQuantity?: number }[];
  };
};

export type ProposePlanInput = {
  weekStart: string;
  dishes: DishInput[];
  /** Omit to use the staples learned from order history. */
  staples?: QuantityInput[];
  extras?: QuantityInput[];
};

const slug = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function createMealPlanner(deps: Deps) {
  const { repos, store, clock, ids } = deps;
  const nowIso = () => clock.now().toISOString();

  async function buildView(plan: Plan): Promise<PlanView> {
    const recipes = await repos.dishes.getRecipes(plan.dishes.map((d) => ({ dishId: d.dishId, version: d.recipeVersion })));
    const ingredientRefs = recipes.flatMap((r) => r.ingredients.flatMap((i) => (i.product ? [i.product] : [])));
    const [config, approved, dishes, catalog, scores] = await Promise.all([
      repos.households.getConfig(plan.householdId),
      repos.approved.listKeys(plan.householdId),
      repos.dishes.listDishes(plan.householdId),
      repos.catalog.get(ingredientRefs),
      repos.ratings.averageDishScores(plan.householdId),
    ]);
    return toPlanView(plan, dishes, recipes, catalog, approved, config, scores);
  }

  async function listHistory(member: Member, limit = 20): Promise<HistoryItemView[]> {
    const plans = (await repos.plans.list(member.householdId, limit)).filter((p) => p.status === 'ordered' || p.status === 'rated');
    const dishes = await repos.dishes.listDishes(member.householdId);
    return Promise.all(
      plans.map(async (p) => {
        const [order, ratings] = await Promise.all([
          p.orderNumber ? repos.orders.get(p.orderNumber) : Promise.resolve(undefined),
          repos.ratings.forPlan(p.id),
        ]);
        const week = ratings.filter((r) => r.target.kind === 'week').at(-1);
        return {
          planId: p.id,
          weekStart: p.weekStart,
          status: p.status,
          store: p.store,
          plannedTotalDkk: Math.round(p.lines.reduce((s, l) => s + l.product.unitPriceDkk * l.quantity, 0) * 100) / 100,
          ...(order ? { orderNumber: order.orderNumber, orderTotalDkk: order.totalDkk, placedAt: order.placedAt } : {}),
          dishes: p.dishes.map((d) => {
            const dish = dishes.find((x) => x.id === d.dishId);
            return { id: d.dishId, name: dish?.name ?? d.dishId, icon: dish?.icon ?? 'other' };
          }),
          ...(week ? { weekScore: week.score } : {}),
        };
      }),
    );
  }

  async function requirePlan(planId: string): Promise<Plan> {
    const plan = await repos.plans.get(planId);
    if (!plan) throw new DomainError('not-found', `No plan ${planId}`);
    return plan;
  }

  async function resolveProducts(refs: ProductRef[]): Promise<Map<string, ProductInfo>> {
    const found = await repos.catalog.get(refs);
    const map = new Map(found.map((p) => [productKey(p), p]));
    const missing = refs.filter((r) => !map.has(productKey(r)));
    if (missing.length > 0) {
      throw new DomainError(
        'unknown-product',
        'Some product numbers have not been seen in a search yet. Search for them first.',
        missing.map((m) => m.productNumber),
      );
    }
    return map;
  }

  /** Finds the dish to use, enforcing a stable identity and the cooldown. */
  async function resolveDish(householdId: string, input: DishInput, weekStart: string): Promise<{ dish: Dish; recipe: Recipe }> {
    const [existingDishes, config, servings, scores] = await Promise.all([
      repos.dishes.listDishes(householdId),
      repos.households.getConfig(householdId),
      repos.dishes.listServings(householdId),
      repos.ratings.averageDishScores(householdId),
    ]);

    let dish = input.dishId ? existingDishes.find((d) => d.id === input.dishId) : undefined;
    if (input.dishId && !dish) throw new DomainError('unknown-dish', `No dish ${input.dishId}`);
    // Same name as an existing dish → the same dish, so the cooldown can't be dodged by renaming.
    dish ??= existingDishes.find((d) => slug(d.name) === slug(input.name));

    if (dish) {
      const verdict = checkDishCooldown(dish.id, weekStart, servings, scores.get(dish.id), config);
      if (!verdict.ok) {
        throw new DomainError(
          verdict.reason === 'retired' ? 'dish-retired' : 'dish-in-cooldown',
          verdict.reason === 'retired'
            ? `${dish.name} is retired (average score ${verdict.averageScore})`
            : `${dish.name} was served ${verdict.lastServed}; allowed again from ${verdict.availableFrom}`,
          { dishId: dish.id, ...verdict },
        );
      }
    } else {
      dish = { id: `${slug(input.name)}-${ids.next('d').slice(-6)}`, name: input.name, icon: input.icon };
      await repos.dishes.saveDish(householdId, dish);
    }

    const previous = await repos.dishes.latestRecipe(dish.id);
    const recipe: Recipe = {
      dishId: dish.id,
      version: (previous?.version ?? 0) + 1,
      servings: input.recipe.servings,
      minutes: input.recipe.minutes,
      steps: input.recipe.steps,
      ingredients: input.recipe.ingredients.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unit: i.unit,
        ...(i.productNumber ? { product: { store: store.store, productNumber: i.productNumber } } : {}),
      })),
    };
    await repos.dishes.saveRecipe(recipe);
    return { dish, recipe };
  }

  function mergeLines(lines: PlanLine[]): PlanLine[] {
    const merged = new Map<string, PlanLine>();
    for (const l of lines) {
      const key = `${l.layer}|${productKey(l.product)}|${l.dishId ?? ''}`;
      const prev = merged.get(key);
      merged.set(key, prev ? { ...prev, quantity: prev.quantity + l.quantity } : l);
    }
    return [...merged.values()];
  }

  async function dinnerLines(dishInputs: { dishId: string; input: DishInput }[]): Promise<PlanLine[]> {
    const wanted = dishInputs.flatMap(({ dishId, input }) =>
      input.recipe.ingredients
        .filter((i) => i.productNumber)
        .map((i) => ({ dishId, productNumber: i.productNumber as string, quantity: i.buyQuantity ?? 1 })),
    );
    const products = await resolveProducts(wanted.map((w) => ({ store: store.store, productNumber: w.productNumber })));
    return wanted.map((w) => ({
      product: products.get(`${store.store}:${w.productNumber}`) as ProductInfo,
      quantity: w.quantity,
      layer: 'dinners' as Layer,
      dishId: w.dishId,
    }));
  }

  async function layerLines(items: QuantityInput[], layer: Layer): Promise<PlanLine[]> {
    const products = await resolveProducts(items.map((i) => ({ store: store.store, productNumber: i.productNumber })));
    return items.map((i) => ({
      product: products.get(`${store.store}:${i.productNumber}`) as ProductInfo,
      quantity: i.quantity,
      layer,
    }));
  }

  async function defaultStaples(): Promise<QuantityInput[]> {
    const orders = await repos.orders.list(12);
    return learnStaples(orders).map((s) => ({ productNumber: s.productNumber, quantity: s.defaultQuantity }));
  }

  return {
    async getHouseholdRules(member: Member) {
      return repos.households.getConfig(member.householdId);
    },

    async getDishHistory(member: Member, weekStart: string) {
      const [dishes, servings, scores, config] = await Promise.all([
        repos.dishes.listDishes(member.householdId),
        repos.dishes.listServings(member.householdId),
        repos.ratings.averageDishScores(member.householdId),
        repos.households.getConfig(member.householdId),
      ]);
      return dishes.map((d) => {
        const lastServed = servings
          .filter((s) => s.dishId === d.id)
          .map((s) => s.weekStart)
          .sort()
          .at(-1);
        return {
          dishId: d.id,
          name: d.name,
          lastServed,
          averageScore: scores.get(d.id),
          availability: checkDishCooldown(d.id, weekStart, servings, scores.get(d.id), config),
        };
      });
    },

    /** Searches the store and remembers what it saw, flagging gluten state for Claude. */
    async searchProducts(member: Member, query: string, limit = 10) {
      const [results, approved, config] = await Promise.all([
        store.searchProducts(query, limit),
        repos.approved.listKeys(member.householdId),
        repos.households.getConfig(member.householdId),
      ]);
      await repos.catalog.upsert(results);
      const { blocked } = partitionLines(
        results.map((p) => ({ product: p, quantity: 1, layer: 'dinners' })),
        approved,
        config,
      );
      const blockedReasons = new Map(blocked.map((b) => [productKey(b.line.product), b.reason]));
      return results.map((p) => ({
        productNumber: p.productNumber,
        name: p.name,
        unitPriceDkk: p.unitPriceDkk,
        unit: p.unit,
        organic: p.organic,
        gluten: blockedReasons.get(productKey(p)) ?? 'approved',
      }));
    },

    async proposePlan(member: Member, input: ProposePlanInput): Promise<PlanView> {
      const resolved = [];
      for (const d of input.dishes) {
        const { dish, recipe } = await resolveDish(member.householdId, d, input.weekStart);
        resolved.push({ dishId: dish.id, recipeVersion: recipe.version, input: d });
      }
      const lines = mergeLines([
        ...(await dinnerLines(resolved)),
        ...(await layerLines(input.staples ?? (await defaultStaples()), 'staples')),
        ...(await layerLines(input.extras ?? [], 'extras')),
      ]);
      const plan: Plan = {
        id: ids.next('plan'),
        householdId: member.householdId,
        store: store.store,
        weekStart: input.weekStart,
        status: 'draft',
        dishes: resolved.map((r) => ({ dishId: r.dishId, recipeVersion: r.recipeVersion })),
        lines,
        createdAt: nowIso(),
      };
      await repos.plans.save(plan);
      return buildView(plan);
    },

    /** Replaces one dish in a draft after feedback. */
    async reviseDish(member: Member, planId: string, replaceDishId: string, input: DishInput): Promise<PlanView> {
      const plan = await requirePlan(planId);
      assertEditable(plan);
      // Revising the same dish keeps its identity; the cooldown does not apply to itself.
      const sameDish = input.dishId === replaceDishId || input.dishId === undefined;
      const { dish, recipe } = sameDish
        ? await (async () => {
            const existing = await repos.dishes.findDish(member.householdId, replaceDishId);
            if (!existing) throw new DomainError('unknown-dish', `No dish ${replaceDishId}`);
            const previous = await repos.dishes.latestRecipe(existing.id);
            const r: Recipe = {
              dishId: existing.id,
              version: (previous?.version ?? 0) + 1,
              servings: input.recipe.servings,
              minutes: input.recipe.minutes,
              steps: input.recipe.steps,
              ingredients: input.recipe.ingredients.map((i) => ({
                name: i.name,
                quantity: i.quantity,
                unit: i.unit,
                ...(i.productNumber ? { product: { store: store.store, productNumber: i.productNumber } } : {}),
              })),
            };
            await repos.dishes.saveRecipe(r);
            return { dish: existing, recipe: r };
          })()
        : await resolveDish(member.householdId, input, plan.weekStart);

      const newLines = await dinnerLines([{ dishId: dish.id, input }]);
      const updated: Plan = {
        ...plan,
        dishes: plan.dishes.map((d) => (d.dishId === replaceDishId ? { dishId: dish.id, recipeVersion: recipe.version } : d)),
        lines: mergeLines([...plan.lines.filter((l) => l.dishId !== replaceDishId), ...newLines]),
      };
      await repos.plans.save(updated);
      return buildView(updated);
    },

    async getPlan(planId: string): Promise<PlanView> {
      return buildView(await requirePlan(planId));
    },

    async getLatestPlan(member: Member): Promise<PlanView | undefined> {
      const plan = await repos.plans.latest(member.householdId);
      return plan ? buildView(plan) : undefined;
    },

    /** Human action only. Never exposed to the model. */
    async approveProducts(member: Member, productNumbers: string[], source: 'manual' | 'order-history' = 'manual') {
      const refs = productNumbers.map((n) => ({ store: store.store, productNumber: n }));
      await resolveProducts(refs);
      const at = nowIso();
      await repos.approved.add(
        member.householdId,
        refs.map((r) => ({ ...r, approvedBy: member.id, approvedAt: at, source })),
      );
    },

    /** Human action only. */
    async approvePlan(member: Member, planId: string): Promise<PlanView> {
      const plan = await requirePlan(planId);
      const [approved, config] = await Promise.all([
        repos.approved.listKeys(plan.householdId),
        repos.households.getConfig(plan.householdId),
      ]);
      const updated = approve(plan, approved, config, member.id, nowIso());
      await repos.plans.save(updated);
      return buildView(updated);
    },

    async reopenPlan(planId: string): Promise<PlanView> {
      const updated = reopen(await requirePlan(planId));
      await repos.plans.save(updated);
      return buildView(updated);
    },

    /** Human action only. The gluten check runs again here, right before the store call. */
    async fillCart(planId: string): Promise<PlanView> {
      const plan = await requirePlan(planId);
      if (plan.status !== 'approved') {
        throw new DomainError('invalid-transition', `Plan ${planId} must be approved before filling the cart`);
      }
      const [approved, config] = await Promise.all([
        repos.approved.listKeys(plan.householdId),
        repos.households.getConfig(plan.householdId),
      ]);
      const { allowed, blocked } = partitionLines(plan.lines, approved, config);
      if (blocked.length > 0) {
        throw new DomainError('gluten-blocked', 'Gluten approval changed since the plan was approved', blocked);
      }
      const quantities = new Map<string, number>();
      for (const l of allowed) {
        quantities.set(l.product.productNumber, (quantities.get(l.product.productNumber) ?? 0) + l.quantity);
      }
      await store.setCartQuantities([...quantities].map(([productNumber, quantity]) => ({ productNumber, quantity })));
      const updated = markInCart(plan, nowIso());
      await repos.plans.save(updated);
      return buildView(updated);
    },

    /** Pulls recent orders, stores snapshots and links them to plans waiting in the cart. */
    async syncOrders(member: Member) {
      const orders = await store.getOrders(10);
      for (const o of orders) {
        if (!(await repos.orders.get(o.orderNumber))) await repos.orders.save(o);
      }
      const linked = await repos.orders.linkedOrderNumbers(member.householdId);
      const waiting = await repos.plans.listByStatus(member.householdId, 'in_cart');
      const results: { planId: string; orderNumber: string }[] = [];
      for (const plan of waiting) {
        const match = matchOrder(plan, orders, linked);
        if (!match) continue;
        linked.add(match.orderNumber);
        await repos.plans.save(markOrdered(plan, match));
        await repos.dishes.addServings(
          member.householdId,
          plan.dishes.map((d) => ({ dishId: d.dishId, weekStart: plan.weekStart })),
        );
        results.push({ planId: plan.id, orderNumber: match.orderNumber });
      }
      return results;
    },

    /**
     * Products from past orders, for a one-time human review before they join
     * the gluten-safe list. Not approved automatically: past orders may hold
     * products bought for someone else or before the rules were strict.
     */
    async approvalCandidatesFromHistory(member: Member, orderCount = 8): Promise<ApprovalCandidateView[]> {
      const orders = await store.getOrders(orderCount);
      const approved = await repos.approved.listKeys(member.householdId);
      const counts = new Map<string, ApprovalCandidateView>();
      const seen: ProductInfo[] = [];
      for (const o of orders) {
        if (!(await repos.orders.get(o.orderNumber))) await repos.orders.save(o);
        for (const l of o.lines) {
          const key = productKey(l);
          if (approved.has(key)) continue;
          const c = counts.get(key) ?? { store: l.store, productNumber: l.productNumber, name: l.name, timesBought: 0 };
          c.timesBought += 1;
          counts.set(key, c);
          seen.push({
            store: l.store,
            productNumber: l.productNumber,
            name: l.name,
            unitPriceDkk: l.quantity > 0 ? Math.round((l.lineTotalDkk / l.quantity) * 100) / 100 : 0,
            organic: /(?<!\p{L})øko/iu.test(l.name),
            glutenLabel: 'unknown',
          });
        }
      }
      // Only add products the catalog does not know yet; search results carry better data.
      const known = new Set((await repos.catalog.get(seen)).map(productKey));
      await repos.catalog.upsert(seen.filter((p) => !known.has(productKey(p))));
      return [...counts.values()].sort((a, b) => b.timesBought - a.timesBought || a.name.localeCompare(b.name));
    },

    listHistory,

    async getHistoryDetail(member: Member, planId: string): Promise<HistoryDetailView> {
      const plan = await requirePlan(planId);
      const [items, view, order, ratings] = await Promise.all([
        listHistory(member, 200),
        buildView(plan),
        plan.orderNumber ? repos.orders.get(plan.orderNumber) : Promise.resolve(undefined),
        repos.ratings.forPlan(plan.id),
      ]);
      const item = items.find((i) => i.planId === planId);
      if (!item) throw new DomainError('not-found', `Plan ${planId} has no order yet`);
      const diff = order ? diffPlanAndOrder(plan, order) : undefined;
      return {
        ...item,
        plan: view,
        ...(order
          ? {
              order: {
                orderNumber: order.orderNumber,
                placedAt: order.placedAt,
                totalDkk: order.totalDkk,
                lines: order.lines.map((l) => ({
                  productNumber: l.productNumber,
                  name: l.name,
                  quantity: l.quantity,
                  lineTotalDkk: l.lineTotalDkk,
                })),
              },
            }
          : {}),
        ...(diff
          ? { diff: { removed: diff.removed.map((r) => r.productNumber), added: diff.added.map((a) => a.productNumber) } }
          : {}),
        ratings: ratings.map((r) => ({
          target: r.target.kind,
          ...(r.target.kind === 'dish' ? { dishId: r.target.dishId } : {}),
          score: r.score,
          ...(r.comment ? { comment: r.comment } : {}),
          memberId: r.memberId,
          createdAt: r.createdAt,
        })),
      };
    },

    async rate(member: Member, target: RatingTarget, score: number, comment?: string) {
      if (!Number.isInteger(score) || score < 0 || score > 10) {
        throw new DomainError('invalid-input', 'Score must be a whole number from 0 to 10');
      }
      const plan = await requirePlan(target.planId);
      if (plan.status !== 'ordered' && plan.status !== 'rated') {
        throw new DomainError('invalid-transition', 'Only ordered weeks can be rated');
      }
      await repos.ratings.add({
        target,
        score,
        ...(comment ? { comment } : {}),
        memberId: member.id,
        createdAt: nowIso(),
      });
      if (target.kind === 'week') await repos.plans.save(markRated(plan));
    },
  };
}

export type MealPlanner = ReturnType<typeof createMealPlanner>;
