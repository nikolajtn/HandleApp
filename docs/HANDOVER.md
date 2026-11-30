# Handover: starting fresh on the private Claude account

The design and scaffolding were done on 29 November 2026 in a chat on the wrong (work) account. Everything worth keeping is in this repo: the spec is `docs/spec.md`, the code is the rest. To continue, attach this file and `docs/spec.md` to a new chat on the private account and paste the prompt at the bottom.

## Where things stand

**Settled** (details and reasons in `docs/spec.md`, "Decisions"):

- Family only. Nikolaj plans in Claude on Sunday; his wife uses a plain web view to approve and rate. One shared Nemlig account is the household.
- 3 large dinners a week plus staples and extras, each with its own subtotal. Rema is never in the plan.
- Zero gluten, enforced in code: a product reaches the cart only if one of us approved that exact Nemlig product number. Past purchases are offered for review, never approved automatically.
- Dishes don't repeat within a configurable number of weeks (default 3); low-rated dishes retire.
- Claude writes the recipes. Simple icons, no AI images yet.
- Nemlig only for now; Bilka later as a whole-basket comparison.
- Stack: React + TypeScript web, Node + TypeScript hexagonal server, handle-mcp as a Python sidecar. Cloud Run (EU) at `plan.vektor.social`, Postgres on Neon's free plan, GitHub Actions.

**Built and tested** (30 November 2026, after `npm install` with real packages; `package-lock.json` is in the repo):

- Domain rules and use cases: 29 tests pass (gluten policy, cooldown, plan lifecycle, summary, order matching, staples, Nemlig mapping, a full week end to end with a fake store).
- `npm run typecheck` passes in all workspaces, and `npm run build` builds the server, web view and both MCP App views.
- The server now uses zod 4 (was 3). Two zod copies made the server type-check run out of memory, and zod below 4.6.6 has a known high-severity advisory. `npm audit` is clean.
- `apps/mcp-ui/src/bridge.ts` matches `@modelcontextprotocol/ext-apps` 1.7.5, as do the UI MIME type and the app-only tool metadata. Whether Claude actually hides app-only tools is still untested, so keep `MCP_APP_ONLY_TOOLS=false`.
- Plan, dish and history screens rendered and checked at phone width, light and dark, Danish copy.

**Written but not yet built or run:** web view, MCP App views, Express/MCP adapters, Postgres repositories, Dockerfiles, Cloud Run service, workflows.

**Guessed, one file each** (see README "Check before the first deploy"):

- handle-mcp argument and field names: `apps/server/src/adapters/driven/nemlig/` (a script dumps the real schemas to compare).
- Where handle-mcp stores the Nemlig login, and whether it rewrites it: `sidecar/handle-mcp/entrypoint.sh`.

**Not built yet:** OAuth so the server can be added as a connector in the Claude app (until then: Claude Code or Desktop with a token header), Bilka, AI images, a settings screen.

## Open questions for us

1. Is 3 weeks the right dish cooldown?
2. Should the plan add meat for the kids at all, or does Rema cover it?
3. How many servings should one big-batch dish make?
4. Also still placeholders: eaters per dinner, and the organic price cap.

## Next steps

1. Create a private GitHub repo from this zip and commit everything, including `package-lock.json`.
2. ~~`npm test` and `npm run typecheck`~~ Done 30 November; all green.
3. Log in to Nemlig with handle-mcp, start the sidecar with `docker compose up -d`, run `npm run sidecar:schemas -w apps/server`, and fix the mapping until `npm run test:contract -w apps/server` passes.
4. Review past purchases in the web view to seed the gluten-safe list.
5. Plan one Sunday from Claude Code against the local server before deploying anything.
6. Then the Google Cloud, Neon and GitHub setup in the README.

## Prompt for the new chat

> I'm building a weekly meal planner for my family as an MCP App on top of handle-mcp (Nemlig). The design and a scaffolded repo were made in an earlier chat; the attached HANDOVER.md says where things stand and spec.md has the decisions. Treat both as settled unless I reopen something. My wife and son have coeliac disease, so the gluten rule is the one thing that must never be weakened. Let's start with next step 1–2: I've unzipped the repo and run npm install; here is the output of npm test and npm run typecheck.
