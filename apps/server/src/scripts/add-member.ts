// Creates the household (if needed) and a member, and prints the member's
// private link. Run once per person:
//   DATABASE_URL=... npm run add-member -- --household home --id nikolaj --name Nikolaj
// The token is shown once and only its hash is stored.

import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { sha256 } from '../adapters/driven/identity/token-identity.ts';
import { defaultHouseholdConfig } from '../domain/index.ts';

const { values } = parseArgs({
  options: {
    household: { type: 'string', default: 'home' },
    id: { type: 'string' },
    name: { type: 'string' },
    'base-url': { type: 'string', default: process.env.WEB_BASE_URL ?? 'https://plan.vektor.social' },
  },
});

if (!values.id || !values.name) throw new Error('Usage: --id nikolaj --name Nikolaj [--household home]');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const pool = new pg.Pool({ connectionString: url });
const token = randomBytes(32).toString('base64url');

await pool.query('insert into households (id, config) values ($1, $2) on conflict (id) do nothing', [
  values.household,
  JSON.stringify(defaultHouseholdConfig),
]);
await pool.query(
  `insert into members (id, household_id, name, token_sha256) values ($1, $2, $3, $4)
   on conflict (id) do update set token_sha256 = excluded.token_sha256, name = excluded.name`,
  [values.id, values.household, values.name, sha256(token)],
);
await pool.end();

console.log(`Member ${values.id} ready. Keep these private:`);
console.log(`  Web view:     ${values['base-url']}/?t=${token}`);
console.log(`  Bearer token: ${token}`);
