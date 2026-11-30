import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { feesFrom, glutenLabelFrom, storeError, toLine, toOrder, toProduct } from './mapping.ts';

// Shapes as handle-mcp v1.12.1 returns them (models.py): money as strings, null for unknown.

describe('nemlig mapping', () => {
  it('reads Danish gluten labels conservatively', () => {
    assert.equal(glutenLabelFrom(['Glutenfri']), 'gluten-free');
    assert.equal(glutenLabelFrom(['Kan indeholde spor af gluten']), 'may-contain');
    assert.equal(glutenLabelFrom(['Allergener: hvede, mælk']), 'contains');
    assert.equal(glutenLabelFrom([undefined]), 'unknown');
    // "may contain" wins over "gluten-free" when both appear.
    assert.equal(glutenLabelFrom(['Glutenfri. Kan indeholde spor af gluten.']), 'may-contain');
  });

  it('flags gluten grains in product names, but not buckwheat or building toys', () => {
    for (const name of ['Rugbrød', 'Bygmel', 'Hvedemel', 'Couscous', 'Bulgur', 'Durum spaghetti', 'Speltflager', 'Semuljegryn']) {
      assert.equal(glutenLabelFrom([name]), 'contains', name);
    }
    for (const name of ['Boghvedemel', 'Majspasta fusilli', 'Byggeklodser', 'Ris basmati', 'Rucola']) {
      assert.notEqual(glutenLabelFrom([name]), 'contains', name);
    }
    assert.equal(glutenLabelFrom(['Glutenfri couscous']), 'gluten-free');
  });

  it('maps a product and spots organic from the name', () => {
    const p = toProduct({
      store: 'nemlig', id: '5051905', name: 'Majspasta fusilli', price: '11.50', brand: 'Schär',
      size: '500 g', unit_price: '23.00', unit: 'kg', ean: null, category: 'Kolonial > Pasta', on_offer: false,
    });
    assert.deepEqual(p, {
      store: 'nemlig',
      productNumber: '5051905',
      name: 'Majspasta fusilli',
      unitPriceDkk: 11.5,
      organic: false,
      glutenLabel: 'unknown',
      unit: '500 g',
    });
    assert.equal(toProduct({ store: 'nemlig', id: '1', name: 'Gulerødder øko.', price: '18.00' })?.organic, true);
    assert.equal(toProduct({ store: 'nemlig', id: '2', name: 'Havregryn glutenfri', price: '30.00', ean: '5701234567890' })?.ean, '5701234567890');
    assert.equal(toProduct({ store: 'nemlig', name: 'No id', price: '1.00' }), undefined);
  });

  it('never maps a product from another store as nemlig', () => {
    assert.equal(toProduct({ store: 'bilkatogo', id: '5051905', name: 'Majspasta', price: '9.95' }), undefined);
    assert.equal(toOrder({ store: 'bilkatogo', id: '1', placed_at: '2026-11-08T10:00:00', total: '100.00' }), undefined);
  });

  it('maps an order with lines, and falls back to the delivery date', () => {
    const o = toOrder({
      store: 'nemlig', id: '1066073050', status: 'Leveret', total: '2252.32',
      placed_at: '2026-11-08T09:12:00+01:00', delivery_start: '2026-11-09T17:00:00+01:00', delivery_end: null,
      lines: [{ product_id: '5057142', name: 'Smørbar original', quantity: 4, line_total: '56.00' }],
    });
    assert.equal(o?.orderNumber, '1066073050');
    assert.equal(o?.placedAt, '2026-11-08T08:12:00.000Z');
    assert.equal(o?.totalDkk, 2252.32);
    assert.deepEqual(o?.lines[0], { store: 'nemlig', productNumber: '5057142', name: 'Smørbar original', quantity: 4, lineTotalDkk: 56 });
    const noDate = toOrder({ store: 'nemlig', id: '2', total: '10.00', placed_at: null, delivery_start: '2026-11-09T17:00:00Z' });
    assert.equal(noDate?.placedAt, '2026-11-09T17:00:00.000Z');
    assert.equal(toOrder({ store: 'nemlig', id: '3', total: '10.00', placed_at: null, delivery_start: null }), undefined);
  });

  it('reads cart lines, fees and per-store errors', () => {
    assert.deepEqual(toLine({ product_id: '5057142', name: 'Smørbar', quantity: 2, line_total: '28.00' }), {
      productNumber: '5057142', name: 'Smørbar', quantity: 2, lineTotalDkk: 28,
    });
    assert.equal(feesFrom({ levering: '39.00', pakning: '19.00' }), 58);
    assert.equal(feesFrom(null), 0);
    assert.equal(storeError({ error: 'nemlig: Intet login til nemlig.' }), 'nemlig: Intet login til nemlig.');
    assert.equal(storeError([{ id: '1' }]), undefined);
  });
});
