// Driven adapter: the Nemlig store, through the handle-mcp sidecar.
// We are an MCP *client* here. Claude never talks to handle-mcp directly.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { OrderSnapshot, ProductInfo } from '../../../domain/index.ts';
import type { Cart, CartLine, StorePort } from '../../../ports/store.ts';
import { listFrom, toOrder, toProduct } from './mapping.ts';

/**
 * Tool names are from the handle-mcp README. Argument names are best guesses:
 * check them against test/contract/tool-schemas.json and adjust here only.
 */
const TOOLS = {
  search: { name: 'search_products', args: (query: string, limit: number) => ({ query, limit }) },
  orders: { name: 'get_orders', args: (limit: number) => ({ limit }) },
  order: { name: 'get_order', args: (orderNumber: string) => ({ order_id: orderNumber }) },
  cart: { name: 'get_cart', args: () => ({}) },
  setCart: {
    name: 'set_cart_quantities',
    args: (lines: CartLine[]) => ({ items: lines.map((l) => ({ product_id: l.productNumber, quantity: l.quantity })) }),
  },
} as const;

export class NemligStore implements StorePort {
  readonly store = 'nemlig' as const;
  private readonly url: URL;
  private client: Client | undefined;

  constructor(sidecarUrl: string) {
    this.url = new URL(sidecarUrl);
  }

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    const client = new Client({ name: 'madplan-server', version: '0.1.0' });
    await client.connect(new StreamableHTTPClientTransport(this.url));
    this.client = client;
    return client;
  }

  /** Calls a tool and returns its structured content, or JSON parsed from its text. */
  async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    let client: Client;
    try {
      client = await this.connect();
    } catch (e) {
      this.client = undefined;
      throw e;
    }
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) {
      const text = Array.isArray(result.content) ? result.content.map((c) => ('text' in c ? c.text : '')).join(' ') : '';
      throw new Error(`handle-mcp ${name} failed: ${text}`);
    }
    if (result.structuredContent !== undefined) return result.structuredContent;
    const text = Array.isArray(result.content)
      ? result.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n')
      : '';
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async listToolSchemas(): Promise<unknown> {
    const client = await this.connect();
    return (await client.listTools()).tools;
  }

  async searchProducts(query: string, limit = 10): Promise<ProductInfo[]> {
    const payload = await this.call(TOOLS.search.name, TOOLS.search.args(query, limit));
    return listFrom(payload, 'products', 'results', 'items').flatMap((raw) => toProduct(raw) ?? []);
  }

  async getOrders(limit: number): Promise<OrderSnapshot[]> {
    const payload = await this.call(TOOLS.orders.name, TOOLS.orders.args(limit));
    const orders = listFrom(payload, 'orders', 'results', 'items').flatMap((raw) => toOrder(raw) ?? []);
    // If the list has no lines, fetch each order in full.
    return Promise.all(
      orders.map(async (o) => {
        if (o.lines.length > 0) return o;
        const full = toOrder((await this.call(TOOLS.order.name, TOOLS.order.args(o.orderNumber))) as Record<string, unknown>);
        return full ?? o;
      }),
    );
  }

  async getCart(): Promise<Cart> {
    const payload = (await this.call(TOOLS.cart.name, TOOLS.cart.args())) as Record<string, unknown>;
    const lines = listFrom(payload, 'lines', 'items').flatMap((l) => {
      const p = toProduct({ ...l, price: l.price ?? l.unit_price ?? 0 });
      const quantity = Number(l.quantity ?? 1);
      return p ? [{ productNumber: p.productNumber, name: p.name, quantity, lineTotalDkk: Number(l.total ?? p.unitPriceDkk * quantity) }] : [];
    });
    return {
      lines,
      totalDkk: Number(payload?.total ?? 0),
      feesDkk: Number(payload?.fees ?? 0),
    };
  }

  async setCartQuantities(lines: CartLine[]): Promise<void> {
    if (lines.length === 0) return;
    await this.call(TOOLS.setCart.name, TOOLS.setCart.args(lines));
  }

  async close(): Promise<void> {
    await this.client?.close();
    this.client = undefined;
  }
}
