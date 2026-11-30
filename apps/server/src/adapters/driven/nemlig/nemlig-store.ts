// Driven adapter: the Nemlig store, through the handle-mcp sidecar.
// We are an MCP *client* here. Claude never talks to handle-mcp directly.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { OrderSnapshot, ProductInfo } from '../../../domain/index.ts';
import type { Cart, CartLine, StorePort } from '../../../ports/store.ts';
import { feesFrom, storeError, toLine, toOrder, toProduct } from './mapping.ts';

const STORE = 'nemlig';
/** handle-mcp's own limits (app.py): results per call, items per cart call, count per product. */
const MAX_RESULTS = 25;
const MAX_ITEMS = 50;
const MAX_QUANTITY = 50;
const clamp = (n: number, max: number) => Math.max(1, Math.min(Math.trunc(n), max));

/**
 * handle-mcp v1.12.1 tools, checked against test/contract/tool-schemas.json.
 * Every call names the store: without it, search and cart answer for every store.
 */
const TOOLS = {
  search: { name: 'search_products', args: (query: string, limit: number) => ({ query, stores: [STORE], limit: clamp(limit, MAX_RESULTS) }) },
  orders: { name: 'get_orders', args: (limit: number) => ({ store: STORE, limit: clamp(limit, MAX_RESULTS) }) },
  order: { name: 'get_order', args: (orderId: string) => ({ store: STORE, order_id: orderId }) },
  cart: { name: 'get_cart', args: () => ({ store: STORE }) },
  setCart: {
    name: 'set_cart_quantities',
    args: (lines: CartLine[]) => ({ store: STORE, items: Object.fromEntries(lines.map((l) => [l.productNumber, l.quantity])) }),
  },
} as const;

type Json = Record<string, unknown>;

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
    const payload = (await this.call(TOOLS.search.name, TOOLS.search.args(query, limit))) as Json;
    const hits = payload?.[STORE];
    const error = storeError(hits);
    if (error) throw new Error(`handle-mcp search_products failed: ${error}`);
    return Array.isArray(hits) ? hits.flatMap((raw) => toProduct(raw as Json) ?? []) : [];
  }

  async getOrders(limit: number): Promise<OrderSnapshot[]> {
    const payload = (await this.call(TOOLS.orders.name, TOOLS.orders.args(limit))) as Json;
    const list = Array.isArray(payload?.orders) ? (payload.orders as Json[]) : [];
    const orders = list.flatMap((raw) => toOrder(raw) ?? []);
    // The list has no lines: fetch each order in full, one at a time to spare the store.
    const full: OrderSnapshot[] = [];
    for (const o of orders) {
      const detail = toOrder((await this.call(TOOLS.order.name, TOOLS.order.args(o.orderNumber))) as Json);
      full.push(detail ?? o);
    }
    return full;
  }

  async getCart(): Promise<Cart> {
    const payload = (await this.call(TOOLS.cart.name, TOOLS.cart.args())) as Json;
    const lines = Array.isArray(payload?.lines) ? (payload.lines as Json[]).flatMap((l) => toLine(l) ?? []) : [];
    const totalDkk = Number(payload?.total ?? 0);
    return { lines, totalDkk: Number.isFinite(totalDkk) ? totalDkk : 0, feesDkk: feesFrom(payload?.fees) };
  }

  /** Sets absolute quantities, at most 50 products per call. Throws if the store did not apply a line. */
  async setCartQuantities(lines: CartLine[]): Promise<void> {
    const tooMany = lines.filter((l) => l.quantity < 0 || l.quantity > MAX_QUANTITY);
    if (tooMany.length > 0) throw new Error(`Quantity must be 0-${MAX_QUANTITY}: ${tooMany.map((l) => l.productNumber).join(', ')}`);
    for (let i = 0; i < lines.length; i += MAX_ITEMS) {
      const payload = (await this.call(TOOLS.setCart.name, TOOLS.setCart.args(lines.slice(i, i + MAX_ITEMS)))) as Json;
      const results = Array.isArray(payload?.results) ? (payload.results as Json[]) : [];
      const failed = results.filter((r) => r.ok === false);
      if (failed.length > 0) {
        const why = failed.map((r) => `${String(r.product_id)}${r.message ? ` (${String(r.message)})` : ''}`).join(', ');
        throw new Error(`Nemlig did not set: ${why}`);
      }
    }
  }

  async close(): Promise<void> {
    await this.client?.close();
    this.client = undefined;
  }
}
