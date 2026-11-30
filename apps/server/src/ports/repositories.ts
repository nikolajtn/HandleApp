// Driven ports for persistence. Postgres in production, in-memory in tests.

import type {
  ApprovedProduct,
  Dish,
  DishServing,
  HouseholdConfig,
  OrderSnapshot,
  Plan,
  ProductInfo,
  ProductRef,
  Rating,
  Recipe,
} from '../domain/index.ts';

export interface HouseholdRepository {
  getConfig(householdId: string): Promise<HouseholdConfig>;
  saveConfig(householdId: string, config: HouseholdConfig): Promise<void>;
}

/** Products we have seen in search results or orders, so plans can be priced. */
export interface ProductCatalog {
  upsert(products: ProductInfo[]): Promise<void>;
  get(refs: ProductRef[]): Promise<ProductInfo[]>;
}

export interface ApprovedProductRepository {
  listKeys(householdId: string): Promise<Set<string>>;
  add(householdId: string, products: ApprovedProduct[]): Promise<void>;
}

export interface DishRepository {
  findDish(householdId: string, dishId: string): Promise<Dish | undefined>;
  listDishes(householdId: string): Promise<Dish[]>;
  saveDish(householdId: string, dish: Dish): Promise<void>;
  latestRecipe(dishId: string): Promise<Recipe | undefined>;
  getRecipes(keys: { dishId: string; version: number }[]): Promise<Recipe[]>;
  saveRecipe(recipe: Recipe): Promise<void>;
  listServings(householdId: string): Promise<DishServing[]>;
  addServings(householdId: string, servings: DishServing[]): Promise<void>;
}

export interface PlanRepository {
  get(planId: string): Promise<Plan | undefined>;
  latest(householdId: string): Promise<Plan | undefined>;
  list(householdId: string, limit: number): Promise<Plan[]>;
  listByStatus(householdId: string, status: Plan['status']): Promise<Plan[]>;
  save(plan: Plan): Promise<void>;
}

export interface OrderRepository {
  get(orderNumber: string): Promise<OrderSnapshot | undefined>;
  list(limit: number): Promise<OrderSnapshot[]>;
  linkedOrderNumbers(householdId: string): Promise<Set<string>>;
  save(order: OrderSnapshot): Promise<void>;
}

export interface RatingRepository {
  add(rating: Rating): Promise<void>;
  forPlan(planId: string): Promise<Rating[]>;
  averageDishScores(householdId: string): Promise<Map<string, number>>;
}

export type Repositories = {
  households: HouseholdRepository;
  catalog: ProductCatalog;
  approved: ApprovedProductRepository;
  dishes: DishRepository;
  plans: PlanRepository;
  orders: OrderRepository;
  ratings: RatingRepository;
};
