// Driving adapters over HTTP: the MCP endpoint for Claude and the JSON API for
// the web view. Both go through the same use cases and the same identity port.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { MealPlanner } from '../../../application/meal-planner.ts';
import { DomainError } from '../../../domain/index.ts';
import type { IdentityPort, Member } from '../../../ports/system.ts';
import { buildMcpServer, type McpOptions } from '../mcp/mcp-server.ts';

type Authed = Request & { member: Member };

const statusFor: Record<DomainError['code'], number> = {
  'invalid-transition': 409,
  'gluten-blocked': 409,
  'dish-in-cooldown': 409,
  'dish-retired': 409,
  'unknown-product': 422,
  'unknown-dish': 404,
  'not-found': 404,
  'invalid-input': 400,
};

export function createHttpApp(deps: { planner: MealPlanner; identity: IdentityPort; mcp: McpOptions; webDistDir: string }) {
  const { planner, identity } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  const auth = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const member = await identity.memberFromAuthorizationHeader(req.headers.authorization);
      if (!member) {
        res.status(401).json({ error: 'unauthorized' });
        return;
      }
      (req as Authed).member = member;
      next();
    } catch (e) {
      next(e);
    }
  };

  // ---- MCP (stateless streamable HTTP: a fresh server per request) ----------
  app.post('/mcp', auth, async (req, res, next) => {
    try {
      const server = buildMcpServer(planner, (req as Authed).member, deps.mcp);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      next(e);
    }
  });
  app.all('/mcp', (_req, res) => {
    res.status(405).set('Allow', 'POST').json({ error: 'method not allowed' });
  });

  // ---- Web view API -------------------------------------------------------
  const api = express.Router();
  api.use(auth);
  const m = (req: Request) => (req as Authed).member;
  const p = (req: Request, name: string) => String(req.params[name]);

  api.get('/me', (req, res) => {
    res.json(m(req));
  });
  api.get('/plans/latest', async (req, res) => {
    res.json((await planner.getLatestPlan(m(req))) ?? null);
  });
  api.get('/plans/:id', async (req, res) => {
    res.json(await planner.getPlan(p(req, 'id')));
  });
  api.post('/plans/:id/approve', async (req, res) => {
    res.json(await planner.approvePlan(m(req), p(req, 'id')));
  });
  api.post('/plans/:id/reopen', async (req, res) => {
    res.json(await planner.reopenPlan(p(req, 'id')));
  });
  api.post('/plans/:id/fill-cart', async (req, res) => {
    res.json(await planner.fillCart(p(req, 'id')));
  });
  api.post('/products/approve', async (req, res) => {
    const productNumbers = (req.body?.productNumbers ?? []) as string[];
    const source = req.body?.source === 'order-history' ? 'order-history' : 'manual';
    await planner.approveProducts(m(req), productNumbers, source);
    res.json({ approved: productNumbers.length });
  });
  api.get('/approval-candidates', async (req, res) => {
    res.json(await planner.approvalCandidatesFromHistory(m(req)));
  });
  api.post('/orders/sync', async (req, res) => {
    res.json(await planner.syncOrders(m(req)));
  });
  api.get('/history', async (req, res) => {
    res.json(await planner.listHistory(m(req)));
  });
  api.get('/history/:planId', async (req, res) => {
    res.json(await planner.getHistoryDetail(m(req), p(req, 'planId')));
  });
  api.post('/ratings', async (req, res) => {
    const { planId, dishId, score, comment } = req.body ?? {};
    await planner.rate(m(req), dishId ? { kind: 'dish', planId, dishId } : { kind: 'week', planId }, Number(score), comment);
    res.status(201).json({ saved: true });
  });
  app.use('/api', api);

  // ---- Static web view ----------------------------------------------------
  if (existsSync(deps.webDistDir)) {
    app.use(express.static(deps.webDistDir, { index: 'index.html' }));
    app.get(/^\/(?!api|mcp).*/, (_req, res) => {
      res.sendFile(join(deps.webDistDir, 'index.html'));
    });
  }

  // ---- Errors ---------------------------------------------------------------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainError) {
      res.status(statusFor[err.code]).json({ error: err.code, message: err.message, details: err.details });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'internal', message: 'Something went wrong' });
  });

  return app;
}
