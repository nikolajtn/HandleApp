// Turns handle-mcp tool results into domain types.
//
// Field names are from handle-mcp v1.12.1 (src/handle_mcp/models.py and docs/tools.md);
// the tool input schemas are in test/contract/tool-schemas.json. Money arrives as a
// string in kroner ("12.95"), dates as ISO strings, unknown facts as null.
//
// handle-mcp gives no allergen data: a product has a name, brand, size, category and
// sometimes an EAN. So the gluten label below can only come from the name and category,
// and "kan indeholde spor af gluten" is never visible here. The approved list is the
// real gate; whoever approves a product checks its label on nemlig.com.

import type { GlutenLabel, OrderSnapshot, ProductInfo } from '../../../domain/index.ts';

type Json = Record<string, unknown>;

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 ? v : typeof v === 'number' ? String(v) : undefined;
const num = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
};

/** "øko." / "økologisk" as a word start. Unicode-aware: \b does not work around "ø". */
export const looksOrganic = (text: string): boolean => /(?<!\p{L})øko/iu.test(text);

/** Gluten grains and wheat products by name. "rug" and "byg" only as a word start (rugbrød, bygmel). */
const GLUTEN_GRAINS =
  /(?<!\p{L})gluten(?!\p{L})|(?<!bog)hvede|(?<!\p{L})(rug|byg(?!ge|n)|emmer|seitan)|spelt|kamut|durum|bulgur|couscous|semulje|wheat|barley|(?<!\p{L})rye(?!\p{L})/u;

/**
 * Reads what gluten information the text gives us. Danish labels:
 * "glutenfri" (gluten-free), "kan indeholde spor af gluten" (may contain traces),
 * and names of gluten grains. Boghvede (buckwheat) is not wheat.
 * Only "contains" and "may-contain" have an effect: they block even an approved product.
 * "gluten-free" never lets an unapproved product through.
 */
export function glutenLabelFrom(texts: (string | undefined)[]): GlutenLabel {
  const t = texts.filter(Boolean).join(' ').toLowerCase();
  if (t.length === 0) return 'unknown';
  if (/(kan indeholde|spor af|may contain)[^.]*gluten/.test(t)) return 'may-contain';
  if (/glutenfri|gluten-free|gluten free|uden gluten/.test(t)) return 'gluten-free';
  if (GLUTEN_GRAINS.test(t)) return 'contains';
  return 'unknown';
}

/** A product from search_products. Products from another store are dropped. */
export function toProduct(raw: Json): ProductInfo | undefined {
  if (raw.store !== undefined && raw.store !== 'nemlig') return undefined;
  const productNumber = str(raw.id);
  const name = str(raw.name);
  const price = num(raw.price);
  if (!productNumber || !name || price === undefined) return undefined;

  const brand = str(raw.brand);
  const category = str(raw.category);
  const unit = str(raw.size);
  const ean = str(raw.ean);

  return {
    store: 'nemlig',
    productNumber,
    name,
    unitPriceDkk: price,
    organic: looksOrganic(`${name} ${brand ?? ''} ${category ?? ''}`),
    glutenLabel: glutenLabelFrom([name, category]),
    ...(unit ? { unit } : {}),
    ...(ean ? { ean } : {}),
  };
}

/** A cart or order line: { product_id, name, quantity, line_total }. */
export function toLine(raw: Json): { productNumber: string; name: string; quantity: number; lineTotalDkk: number } | undefined {
  const productNumber = str(raw.product_id);
  const name = str(raw.name);
  if (!productNumber || !name) return undefined;
  return { productNumber, name, quantity: num(raw.quantity) ?? 1, lineTotalDkk: num(raw.line_total) ?? 0 };
}

/**
 * An order from get_orders (no lines) or get_order (with lines).
 * placed_at can be null; the delivery start is the next best date.
 */
export function toOrder(raw: Json): OrderSnapshot | undefined {
  if (raw.store !== undefined && raw.store !== 'nemlig') return undefined;
  const orderNumber = str(raw.id);
  const placedAt = str(raw.placed_at) ?? str(raw.delivery_start);
  if (!orderNumber || !placedAt) return undefined;
  const lines = Array.isArray(raw.lines)
    ? (raw.lines as Json[]).flatMap((l) => {
        const line = toLine(l);
        return line ? [{ store: 'nemlig' as const, ...line }] : [];
      })
    : [];
  return {
    store: 'nemlig',
    orderNumber,
    placedAt: new Date(placedAt).toISOString(),
    totalDkk: num(raw.total) ?? lines.reduce((s, l) => s + l.lineTotalDkk, 0),
    lines,
  };
}

/** The sum of a cart's fees: { "levering": "39.00", "pakning": "19.00" }. */
export function feesFrom(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  return Object.values(raw as Json).reduce<number>((s, v) => s + (num(v) ?? 0), 0);
}

/** handle-mcp reports one store's failure inside the result, as { error: "..." }. */
export function storeError(value: unknown): string | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? str((value as Json).error) : undefined;
}
