// Composition root: picks the adapters from the environment and starts the server.

import { resolve } from 'node:path';
import pg from 'pg';
import { createInMemoryRepositories, FakeStore } from './adapters/driven/memory/in-memory.ts';
import { postgresTokenIdentity, staticTokenIdentity } from './adapters/driven/identity/token-identity.ts';
import { NemligStore } from './adapters/driven/nemlig/nemlig-store.ts';
import { createPostgresRepositories } from './adapters/driven/postgres/repositories.ts';
import { createHttpApp } from './adapters/driving/http/app.ts';
import { createMealPlanner } from './application/meal-planner.ts';
import type { Repositories } from './ports/repositories.ts';
import type { StorePort } from './ports/store.ts';
import { randomIds, systemClock, type IdentityPort } from './ports/system.ts';

const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`${name} is not set`);
  return v;
};

const root = resolve(env('APP_ROOT', new URL('../../..', import.meta.url).pathname));
const port = Number(env('PORT', '8080'));

let repos: Repositories;
let identity: IdentityPort;
let pool: pg.Pool | undefined;

if (process.env.DATABASE_URL) {
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  repos = createPostgresRepositories(pool);
  identity = postgresTokenIdentity(pool);
} else {
  console.warn('DATABASE_URL not set: using in-memory storage (data is lost on restart)');
  repos = createInMemoryRepositories();
  identity = staticTokenIdentity(JSON.parse(env('MEMBERS', '[{"id":"dev","name":"Dev","householdId":"home","token":"dev-token"}]')));
}

const store: StorePort = env('STORE', 'nemlig') === 'fake' ? new FakeStore() : new NemligStore(env('SIDECAR_URL', 'http://localhost:8081/mcp'));

const planner = createMealPlanner({ repos, store, clock: systemClock, ids: randomIds });

const app = createHttpApp({
  planner,
  identity,
  webDistDir: env('WEB_DIST_DIR', `${root}/apps/web/dist`),
  mcp: {
    uiDistDir: env('MCP_UI_DIST_DIR', `${root}/apps/mcp-ui/dist`),
    webBaseUrl: env('WEB_BASE_URL', `http://localhost:${port}`),
    appOnlyTools: env('MCP_APP_ONLY_TOOLS', 'false') === 'true',
  },
});

const server = app.listen(port, () => console.log(`madplan listening on :${port}`));

const shutdown = () => {
  server.close();
  void pool?.end();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
