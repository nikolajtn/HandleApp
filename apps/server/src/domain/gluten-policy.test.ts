import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkProduct, partitionLines, productKey } from './gluten-policy.ts';
import { config, line, product } from './test-fixtures.ts';

describe('gluten policy', () => {
  const approved = new Set([productKey(product('5051905'))]); // majspasta

  it('allows an approved product with no gluten label', () => {
    assert.deepEqual(checkProduct(product('5051905'), approved, config), { ok: true });
  });

  it('blocks a product nobody approved, even if the store calls it gluten-free', () => {
    const verdict = checkProduct(product('999', { glutenLabel: 'gluten-free' }), approved, config);
    assert.deepEqual(verdict, { ok: false, reason: 'not-approved' });
  });

  it('blocks an approved product when the store says it contains gluten', () => {
    const verdict = checkProduct(product('5051905', { glutenLabel: 'contains' }), approved, config);
    assert.deepEqual(verdict, { ok: false, reason: 'contains' });
  });

  it('blocks "may contain traces" by default', () => {
    const verdict = checkProduct(product('5051905', { glutenLabel: 'may-contain' }), approved, config);
    assert.deepEqual(verdict, { ok: false, reason: 'may-contain' });
  });

  it('matches on store as well as product number', () => {
    const bilka = product('5051905', { store: 'bilka' });
    assert.deepEqual(checkProduct(bilka, approved, config), { ok: false, reason: 'not-approved' });
  });

  it('partitions plan lines into allowed and blocked', () => {
    const { allowed, blocked } = partitionLines([line(product('5051905')), line(product('123'))], approved, config);
    assert.equal(allowed.length, 1);
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0]?.reason, 'not-approved');
  });
});
