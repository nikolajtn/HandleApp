// View models shared by the server, the web view and the MCP App UI.
// Types only: this package has no runtime code.

export type Layer = 'dinners' | 'staples' | 'extras';
export type PlanStatus = 'draft' | 'approved' | 'in_cart' | 'ordered' | 'rated';
export type GlutenState = 'approved' | 'waiting' | 'blocked-by-label';
export type DishIcon = 'soup' | 'curry' | 'pasta' | 'oven' | 'salad' | 'fish' | 'stew' | 'other';

export type PlanSummaryView = {
  totalDkk: number;
  perLayerDkk: Record<Layer, number>;
  dishes: number;
  daysCovered: number;
  products: number;
  store: string;
  gluten: { approved: number; waiting: number };
  organicShare: number;
};

export type IngredientView = {
  name: string;
  quantity: number;
  unit: string;
  product?: { productNumber: string; name: string; gluten: GlutenState };
};

export type DishView = {
  id: string;
  name: string;
  icon: DishIcon;
  recipeVersion: number;
  servings: number;
  minutes: number;
  steps: string[];
  ingredients: IngredientView[];
  averageScore?: number;
};

export type LineView = {
  productNumber: string;
  name: string;
  quantity: number;
  unitPriceDkk: number;
  lineTotalDkk: number;
  layer: Layer;
  organic: boolean;
  gluten: GlutenState;
  dishId?: string;
};

export type PlanView = {
  id: string;
  weekStart: string;
  status: PlanStatus;
  store: string;
  summary: PlanSummaryView;
  dishes: DishView[];
  lines: LineView[];
};

export type RatingView = {
  target: 'week' | 'dish';
  dishId?: string;
  score: number;
  comment?: string;
  memberId: string;
  createdAt: string;
};

export type HistoryItemView = {
  planId: string;
  weekStart: string;
  status: PlanStatus;
  store: string;
  plannedTotalDkk: number;
  orderNumber?: string;
  orderTotalDkk?: number;
  placedAt?: string;
  dishes: { id: string; name: string; icon: DishIcon }[];
  weekScore?: number;
};

export type HistoryDetailView = HistoryItemView & {
  plan: PlanView;
  order?: {
    orderNumber: string;
    placedAt: string;
    totalDkk: number;
    lines: { productNumber: string; name: string; quantity: number; lineTotalDkk: number }[];
  };
  diff?: { removed: string[]; added: string[] };
  ratings: RatingView[];
};

export type ApprovalCandidateView = {
  store: string;
  productNumber: string;
  name: string;
  timesBought: number;
};
