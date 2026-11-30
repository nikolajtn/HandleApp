// Driven port: a grocery store we can search and fill a cart in.
// The Nemlig adapter talks to the handle-mcp sidecar. The core never sees MCP.

import type { OrderSnapshot, ProductInfo, StoreId } from '../domain/index.ts';

export type CartLine = { productNumber: string; quantity: number };

export type Cart = {
  lines: (CartLine & { name: string; lineTotalDkk: number })[];
  totalDkk: number;
  feesDkk: number;
};

export interface StorePort {
  readonly store: StoreId;
  searchProducts(query: string, limit?: number): Promise<ProductInfo[]>;
  getOrders(limit: number): Promise<OrderSnapshot[]>;
  getCart(): Promise<Cart>;
  /** Sets exactly these quantities. Called only by the cart use case, after the gluten check. */
  setCartQuantities(lines: CartLine[]): Promise<void>;
}
