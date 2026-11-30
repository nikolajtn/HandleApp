// Postgres adapters for the repository ports. Plain SQL via node-postgres.

import pg from 'pg';
import {
  defaultHouseholdConfig,
  type Dish,
  type DishIcon,
  type HouseholdConfig,
  type OrderSnapshot,
  type Plan,
  type ProductInfo,
  type Rating,
  type Recipe,
} from '../../../domain/index.ts';
import type { Repositories } from '../../../ports/repositories.ts';

type Row = Record<string, unknown>;

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isoDate = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

function toProduct(r: Row): ProductInfo {
  return {
    store: r.store as ProductInfo['store'],
    productNumber: r.product_number as string,
    name: r.name as string,
    unitPriceDkk: Number(r.unit_price_dkk),
    organic: r.organic as boolean,
    glutenLabel: r.gluten_label as ProductInfo['glutenLabel'],
    ...(r.unit ? { unit: r.unit as string } : {}),
    ...(r.ean ? { ean: r.ean as string } : {}),
  };
}

function toPlan(r: Row): Plan {
  return {
    id: r.id as string,
    householdId: r.household_id as string,
    store: r.store as Plan['store'],
    weekStart: isoDate(r.week_start),
    status: r.status as Plan['status'],
    dishes: r.dishes as Plan['dishes'],
    lines: r.lines as Plan['lines'],
    createdAt: iso(r.created_at),
    ...(r.approved_at ? { approvedAt: iso(r.approved_at) } : {}),
    ...(r.approved_by ? { approvedBy: r.approved_by as string } : {}),
    ...(r.cart_filled_at ? { cartFilledAt: iso(r.cart_filled_at) } : {}),
    ...(r.order_number ? { orderNumber: r.order_number as string } : {}),
  };
}

function toOrder(r: Row): OrderSnapshot {
  return {
    store: r.store as OrderSnapshot['store'],
    orderNumber: r.order_number as string,
    placedAt: iso(r.placed_at),
    totalDkk: Number(r.total_dkk),
    lines: r.lines as OrderSnapshot['lines'],
  };
}

function toRecipe(r: Row): Recipe {
  return {
    dishId: r.dish_id as string,
    version: Number(r.version),
    servings: Number(r.servings),
    minutes: Number(r.minutes),
    steps: r.steps as string[],
    ingredients: r.ingredients as Recipe['ingredients'],
  };
}

const toDish = (r: Row): Dish => ({ id: r.id as string, name: r.name as string, icon: r.icon as DishIcon });

export function createPostgresRepositories(pool: pg.Pool): Repositories {
  const q = async (sql: string, params: unknown[] = []): Promise<Row[]> => (await pool.query(sql, params)).rows as Row[];

  return {
    households: {
      async getConfig(id) {
        const [row] = await q('select config from households where id = $1', [id]);
        return row ? ({ ...defaultHouseholdConfig, ...(row.config as Partial<HouseholdConfig>) } as HouseholdConfig) : defaultHouseholdConfig;
      },
      async saveConfig(id, config) {
        await q(
          `insert into households (id, config) values ($1, $2)
           on conflict (id) do update set config = excluded.config`,
          [id, JSON.stringify(config)],
        );
      },
    },

    catalog: {
      async upsert(products) {
        for (const p of products) {
          await q(
            `insert into products (store, product_number, name, unit_price_dkk, unit, organic, ean, gluten_label, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, now())
             on conflict (store, product_number) do update set
               name = excluded.name, unit_price_dkk = excluded.unit_price_dkk, unit = excluded.unit,
               organic = excluded.organic, ean = coalesce(excluded.ean, products.ean),
               gluten_label = excluded.gluten_label, updated_at = now()`,
            [p.store, p.productNumber, p.name, p.unitPriceDkk, p.unit ?? null, p.organic, p.ean ?? null, p.glutenLabel],
          );
        }
      },
      async get(refs) {
        if (refs.length === 0) return [];
        const rows = await q(
          `select * from products where (store, product_number) in
             (select * from unnest($1::text[], $2::text[]))`,
          [refs.map((r) => r.store), refs.map((r) => r.productNumber)],
        );
        return rows.map(toProduct);
      },
    },

    approved: {
      async listKeys(householdId) {
        const rows = await q('select store, product_number from approved_products where household_id = $1', [householdId]);
        return new Set(rows.map((r) => `${r.store}:${r.product_number}`));
      },
      async add(householdId, products) {
        for (const p of products) {
          await q(
            `insert into approved_products (household_id, store, product_number, approved_by, approved_at, source)
             values ($1, $2, $3, $4, $5, $6) on conflict do nothing`,
            [householdId, p.store, p.productNumber, p.approvedBy, p.approvedAt, p.source],
          );
        }
      },
    },

    dishes: {
      async findDish(householdId, dishId) {
        const [row] = await q('select * from dishes where household_id = $1 and id = $2', [householdId, dishId]);
        return row ? toDish(row) : undefined;
      },
      async listDishes(householdId) {
        return (await q('select * from dishes where household_id = $1 order by name', [householdId])).map(toDish);
      },
      async saveDish(householdId, dish) {
        await q(
          `insert into dishes (id, household_id, name, icon) values ($1, $2, $3, $4)
           on conflict (id) do update set name = excluded.name, icon = excluded.icon`,
          [dish.id, householdId, dish.name, dish.icon],
        );
      },
      async latestRecipe(dishId) {
        const [row] = await q('select * from recipes where dish_id = $1 order by version desc limit 1', [dishId]);
        return row ? toRecipe(row) : undefined;
      },
      async getRecipes(keys) {
        if (keys.length === 0) return [];
        const rows = await q(
          `select * from recipes where (dish_id, version) in
             (select * from unnest($1::text[], $2::int[]))`,
          [keys.map((k) => k.dishId), keys.map((k) => k.version)],
        );
        return rows.map(toRecipe);
      },
      async saveRecipe(r) {
        await q(
          `insert into recipes (dish_id, version, servings, minutes, steps, ingredients)
           values ($1, $2, $3, $4, $5, $6)`,
          [r.dishId, r.version, r.servings, r.minutes, JSON.stringify(r.steps), JSON.stringify(r.ingredients)],
        );
      },
      async listServings(householdId) {
        const rows = await q('select dish_id, week_start from dish_servings where household_id = $1', [householdId]);
        return rows.map((r) => ({ dishId: r.dish_id as string, weekStart: isoDate(r.week_start) }));
      },
      async addServings(householdId, servings) {
        for (const s of servings) {
          await q(
            `insert into dish_servings (household_id, dish_id, week_start) values ($1, $2, $3) on conflict do nothing`,
            [householdId, s.dishId, s.weekStart],
          );
        }
      },
    },

    plans: {
      async get(id) {
        const [row] = await q('select * from plans where id = $1', [id]);
        return row ? toPlan(row) : undefined;
      },
      async latest(householdId) {
        const [row] = await q('select * from plans where household_id = $1 order by created_at desc limit 1', [householdId]);
        return row ? toPlan(row) : undefined;
      },
      async list(householdId, limit) {
        return (await q('select * from plans where household_id = $1 order by week_start desc, created_at desc limit $2', [householdId, limit])).map(toPlan);
      },
      async listByStatus(householdId, status) {
        return (await q('select * from plans where household_id = $1 and status = $2', [householdId, status])).map(toPlan);
      },
      async save(p) {
        await q(
          `insert into plans (id, household_id, store, week_start, status, dishes, lines, created_at,
                              approved_at, approved_by, cart_filled_at, order_number)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           on conflict (id) do update set
             status = excluded.status, dishes = excluded.dishes, lines = excluded.lines,
             approved_at = excluded.approved_at, approved_by = excluded.approved_by,
             cart_filled_at = excluded.cart_filled_at, order_number = excluded.order_number`,
          [
            p.id, p.householdId, p.store, p.weekStart, p.status, JSON.stringify(p.dishes), JSON.stringify(p.lines),
            p.createdAt, p.approvedAt ?? null, p.approvedBy ?? null, p.cartFilledAt ?? null, p.orderNumber ?? null,
          ],
        );
      },
    },

    orders: {
      async get(orderNumber) {
        const [row] = await q('select * from orders where order_number = $1', [orderNumber]);
        return row ? toOrder(row) : undefined;
      },
      async list(limit) {
        return (await q('select * from orders order by placed_at desc limit $1', [limit])).map(toOrder);
      },
      async linkedOrderNumbers(householdId) {
        const rows = await q('select order_number from plans where household_id = $1 and order_number is not null', [householdId]);
        return new Set(rows.map((r) => r.order_number as string));
      },
      async save(o) {
        // Snapshots never change: insert once, ignore later copies.
        await q(
          `insert into orders (order_number, store, placed_at, total_dkk, lines) values ($1, $2, $3, $4, $5)
           on conflict (order_number) do nothing`,
          [o.orderNumber, o.store, o.placedAt, o.totalDkk, JSON.stringify(o.lines)],
        );
      },
    },

    ratings: {
      async add(r: Rating) {
        await q(
          `insert into ratings (plan_id, target, dish_id, score, comment, member_id, created_at)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [r.target.planId, r.target.kind, r.target.kind === 'dish' ? r.target.dishId : null, r.score, r.comment ?? null, r.memberId, r.createdAt],
        );
      },
      async forPlan(planId) {
        const rows = await q('select * from ratings where plan_id = $1 order by created_at', [planId]);
        return rows.map(
          (r): Rating => ({
            target:
              r.target === 'dish'
                ? { kind: 'dish', planId: r.plan_id as string, dishId: r.dish_id as string }
                : { kind: 'week', planId: r.plan_id as string },
            score: Number(r.score),
            ...(r.comment ? { comment: r.comment as string } : {}),
            memberId: r.member_id as string,
            createdAt: iso(r.created_at),
          }),
        );
      },
      async averageDishScores(householdId) {
        const rows = await q(
          `select r.dish_id, round(avg(r.score)::numeric, 1) as avg
             from ratings r join plans p on p.id = r.plan_id
            where p.household_id = $1 and r.target = 'dish'
            group by r.dish_id`,
          [householdId],
        );
        return new Map(rows.map((r) => [r.dish_id as string, Number(r.avg)]));
      },
    },
  };
}
