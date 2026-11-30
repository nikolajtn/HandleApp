import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { productKey } from './gluten-policy.ts';
import { summarize } from './summary.ts';
import { config, line, plan, product } from './test-fixtures.ts';

describe('plan summary', () => {
  it('totals per layer, counts days and gluten status', () => {
    const squash = product('106502', { unitPriceDkk: 30, organic: true });
    const butter = product('5057142', { unitPriceDkk: 18.95 });
    const detergent = product('5064517', { unitPriceDkk: 105.95 });
    const p = plan({
      dishes: [
        { dishId: 'squash-curry', recipeVersion: 1 },
        { dishId: 'dal', recipeVersion: 2 },
      ],
      lines: [line(squash, 2, 'dinners', 'squash-curry'), line(butter, 4, 'staples'), line(detergent, 1, 'extras')],
    });
    const recipes = [
      { dishId: 'squash-curry', version: 1, servings: 8, minutes: 45, steps: [], ingredients: [] },
      { dishId: 'dal', version: 2, servings: 10, minutes: 40, steps: [], ingredients: [] },
    ];
    const approved = new Set([productKey(squash), productKey(butter)]);

    const s = summarize(p, recipes, approved, config);

    assert.deepEqual(s.perLayerDkk, { dinners: 60, staples: 75.8, extras: 105.95 });
    assert.equal(s.totalDkk, 241.75);
    assert.equal(s.dishes, 2);
    assert.equal(s.daysCovered, 4); // 18 servings / 4 eaters
    assert.deepEqual(s.gluten, { approved: 2, waiting: 1 });
    assert.equal(s.organicShare, 0.33);
  });
});
