// Writes handle-mcp's real tool schemas to test/contract/tool-schemas.json,
// so you can check the argument names in nemlig-store.ts against them.
//   SIDECAR_URL=http://localhost:8081/mcp npm run sidecar:schemas -w apps/server

import { writeFile } from 'node:fs/promises';
import { NemligStore } from '../adapters/driven/nemlig/nemlig-store.ts';

const store = new NemligStore(process.env.SIDECAR_URL ?? 'http://localhost:8081/mcp');
const tools = await store.listToolSchemas();
const out = new URL('../../test/contract/tool-schemas.json', import.meta.url);
await writeFile(out, `${JSON.stringify(tools, null, 2)}\n`);
console.log(`Wrote ${out.pathname}`);
await store.close();
