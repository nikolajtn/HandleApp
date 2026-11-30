-- Plain PostgreSQL only: no provider-specific extensions, so the database can
-- move from Neon to anywhere with pg_dump.

create table households (
  id          text primary key,
  config      jsonb not null,
  created_at  timestamptz not null default now()
);

create table members (
  id            text primary key,
  household_id  text not null references households(id),
  name          text not null,
  -- sha256 of the member's bearer token (MVP identity, see README "Identity").
  token_sha256  text unique,
  created_at    timestamptz not null default now()
);

-- Products seen in search results or orders. Prices here are "last seen";
-- plans keep their own snapshot of each line.
create table products (
  store           text not null,
  product_number  text not null,
  name            text not null,
  unit_price_dkk  numeric(10, 2) not null,
  unit            text,
  organic         boolean not null default false,
  ean             text,
  gluten_label    text not null default 'unknown'
                  check (gluten_label in ('gluten-free', 'may-contain', 'contains', 'unknown')),
  updated_at      timestamptz not null default now(),
  primary key (store, product_number)
);
create index products_ean on products (ean) where ean is not null;

-- The gluten allowlist. Rows are only ever added by a human action.
create table approved_products (
  household_id    text not null references households(id),
  store           text not null,
  product_number  text not null,
  approved_by     text not null references members(id),
  approved_at     timestamptz not null,
  source          text not null check (source in ('order-history', 'manual')),
  primary key (household_id, store, product_number)
);

create table dishes (
  id            text primary key,
  household_id  text not null references households(id),
  name          text not null,
  icon          text not null,
  created_at    timestamptz not null default now()
);
create index dishes_household on dishes (household_id);

create table recipes (
  dish_id      text not null references dishes(id),
  version      integer not null,
  servings     integer not null check (servings > 0),
  minutes      integer not null check (minutes >= 0),
  steps        jsonb not null,
  ingredients  jsonb not null,
  created_at   timestamptz not null default now(),
  primary key (dish_id, version)
);

create table dish_servings (
  household_id  text not null references households(id),
  dish_id       text not null references dishes(id),
  week_start    date not null,
  primary key (household_id, dish_id, week_start)
);

create table plans (
  id              text primary key,
  household_id    text not null references households(id),
  store           text not null,
  week_start      date not null,
  status          text not null check (status in ('draft', 'approved', 'in_cart', 'ordered', 'rated')),
  dishes          jsonb not null,
  lines           jsonb not null, -- snapshot: product data and price at planning time
  created_at      timestamptz not null,
  approved_at     timestamptz,
  approved_by     text references members(id),
  cart_filled_at  timestamptz,
  order_number    text unique
);
create index plans_household_week on plans (household_id, week_start desc);
create index plans_household_status on plans (household_id, status);

-- Immutable snapshots of orders as the store reported them.
create table orders (
  order_number  text primary key,
  store         text not null,
  placed_at     timestamptz not null,
  total_dkk     numeric(10, 2) not null,
  lines         jsonb not null
);

create table ratings (
  id          bigint generated always as identity primary key,
  plan_id     text not null references plans(id),
  target      text not null check (target in ('week', 'dish')),
  dish_id     text references dishes(id),
  score       integer not null check (score between 0 and 10),
  comment     text,
  member_id   text not null references members(id),
  created_at  timestamptz not null default now(),
  check ((target = 'dish') = (dish_id is not null))
);
create index ratings_plan on ratings (plan_id);
