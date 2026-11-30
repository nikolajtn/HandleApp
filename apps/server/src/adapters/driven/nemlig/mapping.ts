// Turns handle-mcp tool results into domain types.
//
// The exact field names come from handle-mcp's docs/tools.md, which could not be
// read when this was scaffolded. So the readers below accept the likely
// spellings, and `npm run sidecar:schemas` writes the real tool schemas to
// test/contract/tool-schemas.json. Tighten these functions once you have it.

import type { GlutenLabel, OrderSnapshot, ProductInfo } from '../../../domain/index.ts';

type Json = Record<string, unknown>;

const pick = (o: Json, ...keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined);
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

/**
 * Reads whatever gluten information the store gives us. Danish labels:
 * "glutenfri" (gluten-free), "kan indeholde spor af gluten" (may contain traces),
 * and allergen lists naming gluten or gluten grains.
 */
export function glutenLabelFrom(texts: (string | undefined)[]): GlutenLabel {
  const t = texts.filter(Boolean).join(' ').toLowerCase();
  if (t.length === 0) return 'unknown';
  if (/(kan indeholde|spor af|may contain)[^.]*gluten/.test(t)) return 'may-contain';
  if (/glutenfri|gluten-free|gluten free|uden gluten/.test(t)) return 'gluten-free';
  if (/\bgluten\b|hvede|rug\b|byg\b|spelt|wheat|barley|rye/.test(t)) return 'contains';
  return 'unknown';
}

export function toProduct(raw: Json): ProductInfo | undefined {
  const productNumber = str(pick(raw, 'product_id', 'productId', 'id', 'productNumber', 'sku'));
  const name = str(pick(raw, 'name', 'title'));
  const price = num(pick(raw, 'price', 'unit_price', 'unitPrice', 'price_dkk'));
  if (!productNumber || !name || price === undefined) return undefined;

  const labels = pick(raw, 'labels', 'tags', 'badges');
  const labelText = Array.isArray(labels) ? labels.map(str).join(' ') : str(labels);
  const allergens = pick(raw, 'allergens', 'allergy_info', 'declaration');
  const allergenText = Array.isArray(allergens) ? allergens.map(str).join(' ') : str(allergens);

  const organicRaw = pick(raw, 'organic', 'is_organic', 'ecological');
  const organic = typeof organicRaw === 'boolean' ? organicRaw : looksOrganic(`${name} ${labelText ?? ''}`);
  const unit = str(pick(raw, 'unit', 'description', 'size'));
  const ean = str(pick(raw, 'ean', 'gtin', 'barcode'));

  return {
    store: 'nemlig',
    productNumber,
    name,
    unitPriceDkk: price,
    organic,
    glutenLabel: glutenLabelFrom([labelText, allergenText]),
    ...(unit ? { unit } : {}),
    ...(ean ? { ean } : {}),
  };
}

export function toOrder(raw: Json): OrderSnapshot | undefined {
  const orderNumber = str(pick(raw, 'order_number', 'orderNumber', 'id', 'order_id'));
  const placedAt = str(pick(raw, 'placed_at', 'placedAt', 'date', 'order_date', 'created'));
  if (!orderNumber || !placedAt) return undefined;
  const linesRaw = pick(raw, 'lines', 'items', 'products');
  const lines = Array.isArray(linesRaw)
    ? linesRaw.flatMap((l) => {
        const o = l as Json;
        const productNumber = str(pick(o, 'product_id', 'productId', 'id', 'productNumber'));
        const name = str(pick(o, 'name', 'title'));
        const quantity = num(pick(o, 'quantity', 'qty', 'amount')) ?? 1;
        const lineTotalDkk = num(pick(o, 'total', 'line_total', 'price')) ?? 0;
        return productNumber && name ? [{ store: 'nemlig' as const, productNumber, name, quantity, lineTotalDkk }] : [];
      })
    : [];
  return {
    store: 'nemlig',
    orderNumber,
    placedAt: new Date(placedAt).toISOString(),
    totalDkk: num(pick(raw, 'total', 'total_dkk', 'amount')) ?? lines.reduce((s, l) => s + l.lineTotalDkk, 0),
    lines,
  };
}

/** Finds the list in a tool result, whether it is the payload itself or wrapped. */
export function listFrom(payload: unknown, ...keys: string[]): Json[] {
  if (Array.isArray(payload)) return payload as Json[];
  if (payload && typeof payload === 'object') {
    for (const k of keys) {
      const v = (payload as Json)[k];
      if (Array.isArray(v)) return v as Json[];
    }
  }
  return [];
}
