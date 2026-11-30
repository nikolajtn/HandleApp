// Contract tests against the real handle-mcp sidecar and Nemlig.
// Read-only: they search and read orders, never touch the cart.
// Run nightly in CI and before bumping the pinned handle-mcp commit:
//   SIDECAR_URL=http://localhost:8081/mcp npm run test:contract -w apps/server

import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NemligStore } from '../../src/adapters/driven/nemlig/nemlig-store.ts';

const url = process.env.SIDECAR_URL;

describe('handle-mcp contract', { skip: !url && 'SIDECAR_URL not set' }, () => {
  const store = new NemligStore(url ?? 'http://localhost:8081/mcp');
  after(() => store.close());

  it('exposes the tools the adapter relies on', async () => {
    const tools = (await store.listToolSchemas()) as { name: string }[];
    const names = new Set(tools.map((t) => t.name));
    for (const name of ['search_products', 'get_orders', 'get_order', 'get_cart', 'set_cart_quantities']) {
      assert.ok(names.has(name), `missing tool ${name}`);
    }
  });

  it('maps search results to products with a number, name and price', async () => {
    const products = await store.searchProducts('majspasta', 5);
    assert.ok(products.length > 0, 'no products mapped: check mapping.ts against tool-schemas.json');
    for (const p of products) {
      assert.match(p.productNumber, /\S/);
      assert.ok(p.unitPriceDkk > 0);
    }
  });

  it('maps recent orders with lines', async () => {
    const orders = await store.getOrders(2);
    assert.ok(orders.length > 0, 'no orders mapped');
    assert.ok(orders[0]?.lines.length, 'orders have no lines: check get_order mapping');
  });
});
