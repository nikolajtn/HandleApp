import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInMemoryRepositories, FakeStore } from '../adapters/driven/memory/in-memory.ts';
import { DomainError, type ProductInfo } from '../domain/index.ts';
import type { Member } from '../ports/system.ts';
import { createMealPlanner, type DishInput } from './meal-planner.ts';

const member: Member = { id: 'nikolaj', name: 'Nikolaj', householdId: 'home' };

const p = (productNumber: string, name: string, unitPriceDkk: number, organic = false): ProductInfo => ({
  store: 'nemlig',
  productNumber,
  name,
  unitPriceDkk,
  organic,
  glutenLabel: 'unknown',
});

const curry = (productNumbers: string[] = ['106502', '5603735']): DishInput => ({
  name: 'Butternut squash curry',
  icon: 'curry',
  recipe: {
    servings: 8,
    minutes: 45,
    steps: ['Roast the squash', 'Simmer with coconut milk'],
    ingredients: productNumbers.map((n) => ({ name: n, quantity: 1, unit: 'stk', productNumber: n, buyQuantity: 1 })),
  },
});

describe('meal planner use cases', () => {
  let store: FakeStore;
  let planner: ReturnType<typeof createMealPlanner>;
  let now = new Date('2026-11-29T18:00:00Z');
  let counter = 0;

  beforeEach(() => {
    store = new FakeStore();
    store.products = [
      p('106502', 'Butternut squash øko.', 30, true),
      p('5603735', 'Kokosmælk 17-19%', 8.95),
      p('5057142', 'Smørbar original', 18.95),
      p('5068179', 'Grøntsagsbouillon', 5.5),
    ];
    now = new Date('2026-11-29T18:00:00Z');
    counter = 0;
    planner = createMealPlanner({
      repos: createInMemoryRepositories(),
      store,
      clock: { now: () => now },
      ids: { next: (prefix) => `${prefix}_${++counter}` },
    });
  });

  async function seen() {
    for (const q of ['squash', 'kokos', 'smør', 'bouillon']) await planner.searchProducts(member, q);
  }

  it('refuses product numbers Claude has not searched for', async () => {
    await assert.rejects(
      planner.proposePlan(member, { weekStart: '2026-11-29', dishes: [curry()], staples: [] }),
      (e: unknown) => e instanceof DomainError && e.code === 'unknown-product',
    );
  });

  it('runs a week end to end and never sends unapproved products to the cart', async () => {
    await seen();
    const draft = await planner.proposePlan(member, {
      weekStart: '2026-11-29',
      dishes: [curry(['106502', '5603735', '5068179'])],
      staples: [{ productNumber: '5057142', quantity: 4 }],
    });
    assert.equal(draft.summary.gluten.waiting, 4);

    // Stock cubes are a classic hidden-gluten item: not approved, so the plan can't be approved.
    await planner.approveProducts(member, ['106502', '5603735', '5057142']);
    await assert.rejects(planner.approvePlan(member, draft.id), (e: unknown) => e instanceof DomainError && e.code === 'gluten-blocked');
    assert.equal(store.setCartCalls.length, 0);

    await planner.approveProducts(member, ['5068179']);
    await planner.approvePlan(member, draft.id);
    const inCart = await planner.fillCart(draft.id);
    assert.equal(inCart.status, 'in_cart');
    assert.deepEqual(
      store.setCartCalls[0]?.map((l) => [l.productNumber, l.quantity]).sort(),
      [
        ['106502', 1],
        ['5057142', 4],
        ['5068179', 1],
        ['5603735', 1],
      ],
    );

    // The order shows up later; syncing links it and starts the dish cooldown.
    store.orders = [
      {
        store: 'nemlig',
        orderNumber: '1066073050',
        placedAt: '2026-11-29T20:00:00Z',
        totalDkk: 120,
        lines: [{ store: 'nemlig', productNumber: '106502', name: 'Butternut squash øko.', quantity: 1, lineTotalDkk: 30 }],
      },
    ];
    assert.deepEqual(await planner.syncOrders(member), [{ planId: draft.id, orderNumber: '1066073050' }]);

    await planner.rate(member, { kind: 'week', planId: draft.id }, 8, 'Great curry');
    const history = await planner.listHistory(member);
    assert.equal(history[0]?.weekScore, 8);
    assert.equal(history[0]?.status, 'rated');

    // Same dish again next week is blocked by the cooldown, even under its name.
    await assert.rejects(
      planner.proposePlan(member, { weekStart: '2026-12-06', dishes: [curry()], staples: [] }),
      (e: unknown) => e instanceof DomainError && e.code === 'dish-in-cooldown',
    );
  });

  it('offers past purchases for review instead of approving them silently', async () => {
    store.orders = [
      {
        store: 'nemlig',
        orderNumber: 'o1',
        placedAt: '2026-11-08T10:00:00Z',
        totalDkk: 0,
        lines: [{ store: 'nemlig', productNumber: '5048691', name: 'Digestive', quantity: 1, lineTotalDkk: 27.25 }],
      },
    ];
    const candidates = await planner.approvalCandidatesFromHistory(member);
    assert.equal(candidates.length, 1);
    const draft = await planner.proposePlan(member, {
      weekStart: '2026-11-29',
      dishes: [],
      staples: [],
      extras: [{ productNumber: '5048691', quantity: 1 }],
    });
    assert.equal(draft.summary.gluten.waiting, 1);
  });
});
