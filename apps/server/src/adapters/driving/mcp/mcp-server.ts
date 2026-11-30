// Driving adapter: the MCP App that Claude connects to.
//
// Claude sees only these tools, never handle-mcp's. Tools that are human
// decisions (approving products, approving a plan, filling the cart) are marked
// app-only, so only the plan UI can call them, not the model. Because that
// relies on the host honouring the visibility flag, they are left out entirely
// unless MCP_APP_ONLY_TOOLS=true. Turn it on once you've confirmed Claude hides
// them from the model; until then those actions happen in the web view.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { MealPlanner } from '../../../application/meal-planner.ts';
import { DomainError } from '../../../domain/index.ts';
import type { Member } from '../../../ports/system.ts';

export type McpOptions = {
  uiDistDir: string;
  webBaseUrl: string;
  appOnlyTools: boolean;
};

// MCP Apps (SEP-1865): tools point at a ui:// resource; the host renders it in an iframe.
const UI_MIME = 'text/html;profile=mcp-app';
const PLAN_UI = 'ui://madplan/plan.html';
const HISTORY_UI = 'ui://madplan/history.html';

const icon = z.enum(['soup', 'curry', 'pasta', 'oven', 'salad', 'fish', 'stew', 'other']);
const quantity = z.object({ productNumber: z.string(), quantity: z.number().int().positive() });
const dish = z.object({
  dishId: z.string().optional().describe('Reuse an existing dish from get_dish_history. Omit for a new dish.'),
  name: z.string(),
  icon,
  recipe: z.object({
    servings: z.number().int().positive(),
    minutes: z.number().int().nonnegative(),
    steps: z.array(z.string()),
    ingredients: z.array(
      z.object({
        name: z.string(),
        quantity: z.number().positive(),
        unit: z.string(),
        productNumber: z.string().optional().describe('From search_products. Omit for pantry items we already have.'),
        buyQuantity: z.number().int().positive().optional().describe('How many of the product to buy. Default 1.'),
      }),
    ),
  }),
});

function ok(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: (data ?? {}) as Record<string, unknown>,
  };
}

function fail(e: unknown) {
  const message =
    e instanceof DomainError ? `${e.code}: ${e.message}${e.details ? `\n${JSON.stringify(e.details)}` : ''}` : (e as Error).message;
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

const run = (fn: () => Promise<unknown>) =>
  fn().then(ok, fail);

export function buildMcpServer(planner: MealPlanner, member: Member, opts: McpOptions): McpServer {
  const server = new McpServer({ name: 'madplan', version: '0.1.0' });
  const appOnly = { ui: { visibility: ['app'] } };

  // ---- UI resources -------------------------------------------------------
  for (const [name, uri, file] of [
    ['plan-ui', PLAN_UI, 'plan.html'],
    ['history-ui', HISTORY_UI, 'history.html'],
  ] as const) {
    server.registerResource(name, uri, { mimeType: UI_MIME, description: `Madplan ${name}` }, async () => ({
      contents: [
        {
          uri,
          mimeType: UI_MIME,
          text: await readFile(join(opts.uiDistDir, file), 'utf8'),
          // Lets the iframe load the web fonts; the host may still refuse, and the CSS falls back.
          _meta: { ui: { csp: { resourceDomains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] } } },
        },
      ],
    }));
  }

  // ---- Tools Claude may call ---------------------------------------------
  server.registerTool(
    'get_household_rules',
    {
      title: 'Household rules',
      description:
        'Diet, gluten policy, portions and dish cooldown for this household. Read this before planning. ' +
        'Gluten: zero tolerance, enforced by the server; you cannot approve products.',
      inputSchema: {},
    },
    () => run(() => planner.getHouseholdRules(member)),
  );

  server.registerTool(
    'get_dish_history',
    {
      title: 'Dish history',
      description: 'Dishes served before, their average score, and whether each is available for the given week.',
      inputSchema: { weekStart: z.string().describe('ISO date of the Sunday the plan is for') },
    },
    ({ weekStart }) => run(() => planner.getDishHistory(member, weekStart)),
  );

  server.registerTool(
    'search_products',
    {
      title: 'Search products',
      description:
        "Search Nemlig. Each result has a gluten state: 'approved' means the household approved it; anything " +
        'else will block the plan until a person approves it, so prefer approved products.',
      inputSchema: { query: z.string(), limit: z.number().int().min(1).max(30).optional() },
    },
    ({ query, limit }) => run(() => planner.searchProducts(member, query, limit)),
  );

  server.registerTool(
    'propose_plan',
    {
      title: 'Propose weekly plan',
      description:
        'Create a draft plan: the dinners (with recipes you write), staples and extras. Omit staples to use the ' +
        'ones learned from order history. The server checks gluten approval and dish cooldown. Then call show_plan.',
      inputSchema: {
        weekStart: z.string(),
        dishes: z.array(dish).min(1).max(7),
        staples: z.array(quantity).optional(),
        extras: z.array(quantity).optional(),
      },
    },
    (input) => run(() => planner.proposePlan(member, input)),
  );

  server.registerTool(
    'revise_dish',
    {
      title: 'Revise a dish',
      description: 'Replace or rewrite one dish in a draft plan after feedback.',
      inputSchema: { planId: z.string(), replaceDishId: z.string(), dish },
    },
    ({ planId, replaceDishId, dish: d }) => run(() => planner.reviseDish(member, planId, replaceDishId, d)),
  );

  server.registerTool(
    'show_plan',
    {
      title: 'Show weekly plan',
      description: 'Show a plan (latest if no id) with its summary, dishes and recipes.',
      inputSchema: { planId: z.string().optional() },
      _meta: { ui: { resourceUri: PLAN_UI } },
    },
    ({ planId }) =>
      run(async () => (planId ? planner.getPlan(planId) : planner.getLatestPlan(member)) ?? { message: 'No plans yet' }),
  );

  server.registerTool(
    'show_history',
    {
      title: 'Show history',
      description: 'Past weeks with totals, dishes and ratings.',
      inputSchema: { limit: z.number().int().min(1).max(52).optional() },
      _meta: { ui: { resourceUri: HISTORY_UI } },
    },
    ({ limit }) => run(async () => ({ items: await planner.listHistory(member, limit), webBaseUrl: opts.webBaseUrl })),
  );

  server.registerTool(
    'sync_orders',
    {
      title: 'Sync orders',
      description: 'Fetch recent Nemlig orders and link them to plans waiting in the cart.',
      inputSchema: {},
    },
    () => run(() => planner.syncOrders(member)),
  );

  server.registerTool(
    'rate',
    {
      title: 'Rate a week or a dish',
      description: 'Record a 0–10 score and optional comment, as the user said it. Only for ordered weeks.',
      inputSchema: {
        planId: z.string(),
        dishId: z.string().optional().describe('Omit to rate the whole week'),
        score: z.number().int().min(0).max(10),
        comment: z.string().optional(),
      },
    },
    ({ planId, dishId, score, comment }) =>
      run(async () => {
        await planner.rate(member, dishId ? { kind: 'dish', planId, dishId } : { kind: 'week', planId }, score, comment);
        return { saved: true };
      }),
  );

  // ---- Human decisions: app-only ------------------------------------------
  if (opts.appOnlyTools) {
    server.registerTool(
      'approve_products',
      { title: 'Approve products', description: 'Human action from the plan UI.', inputSchema: { productNumbers: z.array(z.string()).min(1) }, _meta: appOnly },
      ({ productNumbers }) =>
        run(async () => {
          await planner.approveProducts(member, productNumbers);
          return { approved: productNumbers.length };
        }),
    );
    server.registerTool(
      'approve_plan',
      { title: 'Approve plan', description: 'Human action from the plan UI.', inputSchema: { planId: z.string() }, _meta: appOnly },
      ({ planId }) => run(() => planner.approvePlan(member, planId)),
    );
    server.registerTool(
      'fill_cart',
      { title: 'Fill Nemlig cart', description: 'Human action from the plan UI.', inputSchema: { planId: z.string() }, _meta: appOnly },
      ({ planId }) => run(() => planner.fillCart(planId)),
    );
    server.registerTool(
      'get_history_detail',
      { title: 'Week detail', description: 'Used by the history UI.', inputSchema: { planId: z.string() }, _meta: appOnly },
      ({ planId }) => run(() => planner.getHistoryDetail(member, planId)),
    );
  }

  return server;
}
