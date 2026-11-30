import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from './errors.ts';
import { productKey } from './gluten-policy.ts';
import { approve, markInCart, markOrdered, markRated, reopen } from './plan.ts';
import { config, line, order, plan, product } from './test-fixtures.ts';

describe('plan lifecycle', () => {
  const pasta = product('5051905');
  const approved = new Set([productKey(pasta)]);

  it('approves a draft when every line is gluten-approved', () => {
    const p = approve(plan({ lines: [line(pasta)] }), approved, config, 'nikolaj', '2026-11-29T19:00:00Z');
    assert.equal(p.status, 'approved');
    assert.equal(p.approvedBy, 'nikolaj');
  });

  it('refuses to approve while a line waits for gluten approval', () => {
    const draft = plan({ lines: [line(pasta), line(product('777', { name: 'Unknown stock cube' }))] });
    assert.throws(
      () => approve(draft, approved, config, 'nikolaj', '2026-11-29T19:00:00Z'),
      (e: unknown) => e instanceof DomainError && e.code === 'gluten-blocked',
    );
  });

  it('walks the full lifecycle', () => {
    let p = approve(plan({ lines: [line(pasta)] }), approved, config, 'nikolaj', '2026-11-29T19:00:00Z');
    p = markInCart(p, '2026-11-29T19:05:00Z');
    p = markOrdered(p, order('1066073050', '2026-11-29T20:00:00Z', []));
    p = markRated(p);
    assert.equal(p.status, 'rated');
    assert.equal(p.orderNumber, '1066073050');
  });

  it('can reopen an approved plan for changes', () => {
    const p = reopen(approve(plan({ lines: [line(pasta)] }), approved, config, 'nikolaj', '2026-11-29T19:00:00Z'));
    assert.equal(p.status, 'draft');
    assert.equal(p.approvedBy, undefined);
  });

  it('does not let a draft skip straight to the cart', () => {
    assert.throws(() => markInCart(plan(), '2026-11-29T19:05:00Z'), DomainError);
  });
});
