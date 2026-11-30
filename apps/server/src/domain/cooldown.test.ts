import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addWeeks, checkDishCooldown, weeksBetween } from './cooldown.ts';
import { config } from './test-fixtures.ts';

describe('dish cooldown', () => {
  const served = [{ dishId: 'dal', weekStart: '2026-11-01' }];

  it('counts whole weeks', () => {
    assert.equal(weeksBetween('2026-11-01', '2026-11-29'), 4);
    assert.equal(addWeeks('2026-11-01', 4), '2026-11-29');
  });

  it('allows a dish never served before', () => {
    assert.deepEqual(checkDishCooldown('new-dish', '2026-11-29', served, undefined, config), { ok: true });
  });

  it('blocks a dish within 3 weeks and says when it is allowed again', () => {
    const verdict = checkDishCooldown('dal', '2026-11-22', served, 8, config);
    assert.deepEqual(verdict, { ok: false, reason: 'cooldown', lastServed: '2026-11-01', availableFrom: '2026-11-29' });
  });

  it('allows the dish in the fourth week', () => {
    assert.deepEqual(checkDishCooldown('dal', '2026-11-29', served, 8, config), { ok: true });
  });

  it('retires a dish rated below the threshold', () => {
    const verdict = checkDishCooldown('dal', '2027-01-10', served, 3, config);
    assert.deepEqual(verdict, { ok: false, reason: 'retired', averageScore: 3 });
  });

  it('respects a different configured cooldown', () => {
    const oneWeek = { dishCooldown: { minWeeksBeforeRepeat: 1, neverRepeatBelowScore: 4 } };
    assert.deepEqual(checkDishCooldown('dal', '2026-11-15', served, 8, oneWeek), { ok: true });
  });
});
