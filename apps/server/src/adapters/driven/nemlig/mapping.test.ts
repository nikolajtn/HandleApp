import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { glutenLabelFrom, listFrom, toOrder, toProduct } from './mapping.ts';

describe('nemlig mapping', () => {
  it('reads Danish gluten labels conservatively', () => {
    assert.equal(glutenLabelFrom(['Glutenfri']), 'gluten-free');
    assert.equal(glutenLabelFrom(['Kan indeholde spor af gluten']), 'may-contain');
    assert.equal(glutenLabelFrom(['Allergener: hvede, mælk']), 'contains');
    assert.equal(glutenLabelFrom([undefined]), 'unknown');
    // "may contain" wins over "gluten-free" when both appear.
    assert.equal(glutenLabelFrom(['Glutenfri. Kan indeholde spor af gluten.']), 'may-contain');
  });

  it('maps a product and spots organic from the name', () => {
    const p = toProduct({ id: 5051905, name: 'Majspasta fusilli', price: '11,50', labels: ['Glutenfri'] });
    assert.deepEqual(p, {
      store: 'nemlig',
      productNumber: '5051905',
      name: 'Majspasta fusilli',
      unitPriceDkk: 11.5,
      organic: false,
      glutenLabel: 'gluten-free',
    });
    assert.equal(toProduct({ id: 1, name: 'Gulerødder øko.', price: 18 })?.organic, true);
    assert.equal(toProduct({ name: 'No id', price: 1 }), undefined);
  });

  it('maps an order and finds wrapped lists', () => {
    const o = toOrder({
      order_number: '1066073050',
      date: '2026-11-08',
      total: 2252.32,
      items: [{ product_id: '5057142', name: 'Smørbar original', quantity: 4, total: 56 }],
    });
    assert.equal(o?.lines[0]?.quantity, 4);
    assert.equal(o?.totalDkk, 2252.32);
    assert.deepEqual(listFrom({ products: [{ a: 1 }] }, 'results', 'products'), [{ a: 1 }]);
  });
});
