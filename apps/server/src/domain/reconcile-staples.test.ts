import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { diffPlanAndOrder, matchOrder } from './reconcile.ts';
import { learnStaples } from './staples.ts';
import { line, order, plan, product } from './test-fixtures.ts';

const ol = (productNumber: string, name: string, quantity: number) => ({
  store: 'nemlig' as const,
  productNumber,
  name,
  quantity,
  lineTotalDkk: quantity * 10,
});

describe('order matching', () => {
  const inCart = plan({ status: 'in_cart', cartFilledAt: '2026-11-29T19:00:00Z', lines: [line(product('1')), line(product('2'))] });

  it('links the first order placed after the cart was filled', () => {
    const orders = [
      order('old', '2026-11-22T10:00:00Z', []),
      order('second', '2026-11-30T10:00:00Z', []),
      order('first', '2026-11-29T21:00:00Z', []),
    ];
    assert.equal(matchOrder(inCart, orders, new Set())?.orderNumber, 'first');
  });

  it('skips orders already linked to another plan', () => {
    const orders = [order('first', '2026-11-29T21:00:00Z', []), order('second', '2026-11-30T10:00:00Z', [])];
    assert.equal(matchOrder(inCart, orders, new Set(['first']))?.orderNumber, 'second');
  });

  it('ignores orders outside the window', () => {
    assert.equal(matchOrder(inCart, [order('late', '2026-12-10T10:00:00Z', [])], new Set()), undefined);
  });

  it('diffs what was planned against what was ordered', () => {
    const o = order('first', '2026-11-29T21:00:00Z', [ol('2', 'B', 1), ol('3', 'C', 1)]);
    const diff = diffPlanAndOrder(inCart, o);
    assert.deepEqual(diff.removed.map((p) => p.productNumber), ['1']);
    assert.deepEqual(diff.added.map((p) => p.productNumber), ['3']);
  });
});

describe('staples', () => {
  it('learns products bought in most recent orders at their usual quantity', () => {
    const orders = [
      order('a', '2026-11-08T10:00:00Z', [ol('5057142', 'Smørbar original', 4), ol('701012', 'Letmælk', 1)]),
      order('b', '2026-11-15T10:00:00Z', [ol('5057142', 'Smørbar original', 4), ol('5604789', 'Pletfjerner', 1)]),
      order('c', '2026-11-22T10:00:00Z', [ol('5057142', 'Smørbar original', 3), ol('701012', 'Letmælk', 2)]),
    ];
    const staples = learnStaples(orders);
    assert.deepEqual(
      staples.map((s) => [s.productNumber, s.defaultQuantity, s.share]),
      [
        ['5057142', 4, 1],
        ['701012', 2, 0.67],
      ],
    );
  });
});
