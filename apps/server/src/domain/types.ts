// Domain types. No imports from outside the domain, no runtime dependencies.
// Written as erasable TypeScript so Node can run it directly (type stripping).

export type StoreId = 'nemlig' | 'bilka';

export type ProductRef = {
  store: StoreId;
  productNumber: string;
};

/** What the store data says about gluten. 'unknown' is the normal case today. */
export type GlutenLabel = 'gluten-free' | 'may-contain' | 'contains' | 'unknown';

export type ProductInfo = ProductRef & {
  name: string;
  unitPriceDkk: number;
  unit?: string;
  organic: boolean;
  ean?: string;
  glutenLabel: GlutenLabel;
};

export type ApprovalSource = 'order-history' | 'manual';

export type ApprovedProduct = ProductRef & {
  approvedBy: string;
  approvedAt: string; // ISO timestamp
  source: ApprovalSource;
};

export type Layer = 'dinners' | 'staples' | 'extras';

export type PlanLine = {
  product: ProductInfo;
  quantity: number;
  layer: Layer;
  /** Set for dinner lines: which dish the product is for. */
  dishId?: string;
};

export type Ingredient = {
  name: string;
  quantity: number;
  unit: string;
  product?: ProductRef;
};

export type Recipe = {
  dishId: string;
  version: number;
  servings: number;
  minutes: number;
  steps: string[];
  ingredients: Ingredient[];
};

export type DishIcon = 'soup' | 'curry' | 'pasta' | 'oven' | 'salad' | 'fish' | 'stew' | 'other';

export type Dish = {
  id: string;
  name: string;
  icon: DishIcon;
};

export type PlannedDish = {
  dishId: string;
  recipeVersion: number;
};

export type PlanStatus = 'draft' | 'approved' | 'in_cart' | 'ordered' | 'rated';

export type Plan = {
  id: string;
  householdId: string;
  store: StoreId;
  weekStart: string; // ISO date, the Sunday the plan is for
  status: PlanStatus;
  dishes: PlannedDish[];
  lines: PlanLine[];
  createdAt: string;
  approvedAt?: string;
  approvedBy?: string;
  cartFilledAt?: string;
  orderNumber?: string;
};

export type OrderLine = ProductRef & {
  name: string;
  quantity: number;
  lineTotalDkk: number;
};

/** Immutable snapshot of an order as the store reported it. */
export type OrderSnapshot = {
  store: StoreId;
  orderNumber: string;
  placedAt: string;
  totalDkk: number;
  lines: OrderLine[];
};

/** A dish that was part of a plan that got ordered. Drives the cooldown. */
export type DishServing = {
  dishId: string;
  weekStart: string;
};

export type RatingTarget = { kind: 'week'; planId: string } | { kind: 'dish'; planId: string; dishId: string };

export type Rating = {
  target: RatingTarget;
  score: number; // 0–10
  comment?: string;
  memberId: string;
  createdAt: string;
};

export type HouseholdConfig = {
  dinnersPerWeek: number;
  /** How many people eat a dinner; used to turn servings into days of food. */
  eatersPerDinner: number;
  servingsPerDish: number;
  organic: { prefer: boolean; maxPremiumPct: number };
  dishCooldown: { minWeeksBeforeRepeat: number; neverRepeatBelowScore: number };
  gluten: { blockMayContain: boolean };
};

export const defaultHouseholdConfig: HouseholdConfig = {
  dinnersPerWeek: 3,
  eatersPerDinner: 4, // TODO: set to your household
  servingsPerDish: 8, // TODO: open question in the spec
  organic: { prefer: true, maxPremiumPct: 30 }, // TODO: open question in the spec
  dishCooldown: { minWeeksBeforeRepeat: 3, neverRepeatBelowScore: 4 },
  gluten: { blockMayContain: true },
};
