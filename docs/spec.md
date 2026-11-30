# Family Meal Planner — MVP Spec

Nov 29, 2026 · @Nikolaj Thiesen Nielsen

## Summary

A weekly planner that proposes 3 large, gluten-free, mostly vegetarian
dinners plus the recurring basics, and fills our Nemlig cart. We always
check and pay ourselves on nemlig.com.

It runs as an MCP App inside Claude, where Nikolaj plans on Sunday. A
plain web view lets us both review, approve and rate without an LLM. The
goals are less Sunday planning time, visible cost per part of the
basket, and zero gluten in the cart.

Out of scope for the MVP: Rema (bought on the side, never in the plan),
other households, an OpenAI host, and ordering or payment.

## Decisions

Ten decisions from the design session on 29 November 2026.

| \#  | Topic         | Decision                                                                                                            |
|-----|---------------|---------------------------------------------------------------------------------------------------------------------|
| 1   | Users         | Our family only for the MVP                                                                                         |
| 2   | Rema          | Not in the plan at all; bought on the side as today                                                                 |
| 3   | Gluten safety | Approved list keyed on Nemlig product numbers, seeded from order history; unknown products are blocked              |
| 4   | Basket        | Three layers with their own subtotals: dinners, staples, extras                                                     |
| 5   | Store         | Nemlig only at first; Bilka later as a whole-basket comparison once product matching works; never split one basket  |
| 6   | History       | The actual order is the source of truth, linked to the plan; ratings per week and per dish                          |
| 7   | Accounts      | Nikolaj plans in his personal Claude; his wife uses a plain web view; the shared Nemlig account is the household    |
| 8   | handle-mcp    | Python sidecar container next to our Node server, behind it, never exposed to Claude                                |
| 9   | Recipes       | Claude writes them; a configurable cooldown stops repeats; simple icons instead of AI images in the MVP             |
| 10  | Hosting       | Google Cloud Run in the EU at plan.vektor.social, PostgreSQL on Neon's free plan for data, GitHub Actions for CI/CD |

## Household rules

The rules live as configuration in the domain core. The gluten rule is
enforced in code, never only in a prompt.

- **Gluten:** none, ever. A product enters the cart only if its Nemlig
  product number is on the approved list. Products marked "kan indeholde
  spor af gluten" are blocked. Claude can suggest a product; only one of
  us can approve it.

- **Diet:** adult dishes are vegetarian or fish. The children may have
  meat as an add-on.

- **Organic:** preferred when an approved organic variant exists, within
  a price premium cap we set.

- **Portions:** 3 dinners a week, cooked in large batches that stretch
  over several evenings.

- **Dish cooldown:** a dish is not repeated within a set number of
  weeks. Dishes we rate low are not proposed again.

household:  
dinnersPerWeek: 3  
servingsPerDish: TBD  
diet: { adults: vegetarian-or-fish, kids: meat-allowed }  
gluten: { policy: approved-list-only, blockMayContain: true }  
organic: { prefer: true, maxPremiumPct: TBD }  
dishCooldown: { minWeeksBeforeRepeat: 3, neverRepeatBelowScore: TBD }

## Weekly plan

Each plan has a summary, three layers with their own subtotals, and a
list of dishes we can open.

| Layer   | What it holds                               | Who decides                                   | Examples from the 8 November order                |
|---------|---------------------------------------------|-----------------------------------------------|---------------------------------------------------|
| Dinners | Ingredients for the 3 dishes                | Claude proposes, we approve                   | Butternut squash, tofu, majspasta, kokosmælk      |
| Staples | Recurring basics learned from order history | Standing list; quantities editable with a tap | Smørbar ×4, organic eggs, letmælk, coffee, cheese |
| Extras  | Household items and treats                  | Only when we ask in chat                      | Laundry detergent, diapers, batteries, snacks     |

The summary shows:

- Total price and the subtotal per layer

- Number of dishes and the days of food they cover

- Number of products in the cart

- Store, delivery fee and packing fee

- Gluten status: all approved, or how many items wait for approval

- Share of organic products

Opening a dish shows its name and icon, servings, cooking time, recipe
steps, and each ingredient with its product and approval status. From
there we can rate it (0–10 plus a comment) or ask Claude to change it;
the revised recipe is saved as a new version.

## Architecture

Everything runs as one Cloud Run service with two containers: our Node
server and a pinned handle-mcp sidecar. Claude and the web view talk
only to the Node server, so the domain core is the one place where
gluten and cooldown are checked.

<img src="architecture.png"
style="width:6in;height:4.57143in"
alt="architecture · one pod, two containers" />

architecture · one pod, two containers

The sidecar keeps the Nemlig login out of the Node container, and Claude
never sees handle-mcp's own tools.

## Domain model

The core holds three rules that no adapter can bypass:

1.  A cart line can only reference an approved product.

2.  A dish cannot be planned inside its cooldown.

3.  Order and plan snapshots never change after they are stored.

| Entity          | Key fields                                                | Notes                                                   |
|-----------------|-----------------------------------------------------------|---------------------------------------------------------|
| Household       | id, members, Nemlig account, config                       | One Nemlig account is one household                     |
| Member          | id, name, login identity                                  | Nikolaj and his wife                                    |
| Product         | store, product number, name, EAN, price, organic          | Snapshot of store data                                  |
| ApprovedProduct | store, product number, approved by, approved at, source   | The gluten allowlist; source is order history or manual |
| Dish            | dish id, name, icon type, last served week, average score | Stable identity so the cooldown works                   |
| Recipe          | dish id, version, servings, steps, ingredients            | Written by Claude; a new version after feedback         |
| Ingredient      | name, quantity, unit, product number, gluten status       | Resolved to an approved product before the cart         |
| StaplePattern   | product number, default quantity, cadence                 | Learned from order history                              |
| Plan            | week, status, dishes, staples, extras, totals             | See Plan lifecycle                                      |
| OrderSnapshot   | order number, date, lines, total                          | From get_orders; immutable                              |
| Rating          | target (week or dish), score 0–10, comment, member        | Feeds the next plans                                    |

Dish identity matters: Claude names dishes freely, so "spinach dal" and
"dal with spinach" must map to one dish. When Claude proposes a dish, it
either reuses an existing dish id from the history tool or creates a new
one, and the server checks the cooldown.

## Ports and adapters

The server never calls an LLM. Claude is a driving client through MCP,
so the Claude and OpenAI adapters from the first idea are not needed. A
future OpenAI host would connect through MCP Apps too, since it is an
open standard.

| Port             | Direction | MVP adapter                                                           | Later                                 |
|------------------|-----------|-----------------------------------------------------------------------|---------------------------------------|
| MCP tools and UI | Driving   | McpAppAdapter: our tools plus React UI resources rendered in Claude   | Other MCP Apps hosts                  |
| Web view         | Driving   | WebAdapter: React page to view, approve and rate, no LLM              | —                                     |
| StorePort        | Driven    | NemligStoreAdapter: MCP client to the handle-mcp sidecar              | BilkaStoreAdapter on the same sidecar |
| Repositories     | Driven    | PostgreSQL on Neon, plain SQL only (Cloud Run has no persistent disk) | Self-hosted PostgreSQL via pg_dump    |
| IdentityPort     | Driven    | OAuth for the connector and the web view; two members                 | —                                     |
| ImagePort        | Driven    | Static icon per dish type                                             | Image API, one cached image per dish  |

The React components for plan, dish and history are shared between the
MCP App UI and the web view.

## MCP tools

Claude sees only our tools, never handle-mcp's. Approvals are human
actions: if Claude could call them, the gluten rule would be a
suggestion.

| Tool                     | Called by    | Writes | Purpose                                                                                                 |
|--------------------------|--------------|--------|---------------------------------------------------------------------------------------------------------|
| get_household_rules      | Claude       | No     | Diet, gluten policy, portions, cooldown                                                                 |
| get_dish_history         | Claude       | No     | Past dishes, scores, which are inside their cooldown                                                    |
| search_products          | Claude       | No     | Store search through the gluten filter; unapproved hits are flagged                                     |
| propose_plan             | Claude       | Draft  | Dishes, staples, extras; the server checks gluten and cooldown and returns the summary with the plan UI |
| revise_dish              | Claude       | Draft  | Changes one dish after feedback                                                                         |
| show_plan / show_history | Claude       | No     | Opens the plan or history UI                                                                            |
| approve_products         | UI only      | Yes    | Adds products to the gluten allowlist                                                                   |
| approve_plan             | UI only      | Yes    | Locks the plan                                                                                          |
| fill_cart                | UI only      | Yes    | Runs the gluten policy, then sets quantities in the Nemlig cart                                         |
| rate                     | UI or Claude | Yes    | Week or dish score with a comment                                                                       |

"UI only" means the tool is hidden from the model and callable only from
the app UI or the web view. If the MCP Apps version we target cannot
hide a tool from the model, these actions live only in the web view.

## Plan lifecycle

A plan moves through five states, and the order we actually placed is
the source of truth for history.

1.  **Draft:** Claude proposes; the server checks gluten and cooldown.

2.  **Approved:** one of us taps approve.

3.  **In cart:** fill_cart puts the approved lines in the Nemlig cart.
    Unapproved lines are never sent.

4.  **Ordered:** detected, not reported. On next open, the server calls
    get_orders and matches the first order placed after the cart was
    filled. Plan and order are stored as snapshots.

5.  **Rated:** a week score 0–10 with a comment, and a score per dish.

The difference between plan and order feeds back into planning. Items we
remove every week leave the staples list; items we add every week join
it. A history entry shows date, total, store, dishes, the week score,
and both snapshots.

## Deployment

One Cloud Run service in an EU region (europe-north1, Finland) at
plan.vektor.social, deployed from GitHub Actions. A new Google Cloud
account comes with trial credit; after that, scale-to-zero should keep
family traffic inside the free tier. Check the current quotas before
relying on it.

| Part    | Choice                                                                                                                                                     |
|---------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Service | Cloud Run; Node container as ingress, handle-mcp as sidecar on localhost; min 0 and max 1 instance                                                         |
| Data    | PostgreSQL on Neon's free plan in an EU region; standard Postgres features only, so it can move anywhere; official Postgres Docker image locally and in CI |
| Secrets | Secret Manager: Nemlig login, OAuth secrets, database connection string                                                                                    |
| Domain  | plan.vektor.social; MCP endpoint at /mcp, web view at /                                                                                                    |
| Images  | Artifact Registry                                                                                                                                          |
| CI/CD   | GitHub Actions with Workload Identity Federation; no cloud keys stored in GitHub                                                                           |

Max 1 instance keeps a single owner of the Nemlig session and cart.

Pipeline:

1.  Pull request: lint, unit tests and gluten policy tests. A failing
    gluten test blocks the merge.

2.  Merge to main: build both images, push them to Artifact Registry,
    run the SQL migrations against Neon, then deploy a new Cloud Run
    revision.

3.  Nightly: handle-mcp contract tests against Nemlig, so an API change
    shows up before Sunday.

Expected cost is roughly zero: Neon's free plan never bills overages,
and Cloud Run should stay inside Google's free tier. Set a billing
budget alert at a low amount on day one anyway.

## MVP and build order

Check these in handle-mcp and Claude before writing app code:

- [ ] Does product data include an allergen field, a gluten-free label
  or an EAN? EAN decides how cheap the Bilka step is.

- [ ] Does handle-mcp support HTTP transport, or does it need a
  stdio-to-HTTP proxy in its container?

- [ ] Where does handle-mcp store the Nemlig session, and does it
  rewrite it on refresh? If so, it needs a writable store that survives
  Cloud Run restarts.

- [ ] How far back does get_orders go, and do its lines carry product
  numbers?

- [ ] Can Nikolaj's personal Claude plan add a custom connector with MCP
  Apps, and can a tool be hidden from the model?

- [ ] Is Cloud Run custom domain mapping available in the chosen region,
  or does plan.vektor.social need a load balancer in front?

- [ ] Pin a handle-mcp commit and write contract tests against it.

Build order:

1.  Sidecar plus NemligStoreAdapter with contract tests

2.  Approved list seeded from order history, with the gluten policy and
    its unit tests

3.  Staples learned from order history

4.  MCP tools without UI; plan two Sundays in plain Claude chat

5.  MCP App UI: plan summary, dish list, dish detail

6.  Web view: plan, approve, rate, history

7.  Reconciliation of plan against order, with ratings feeding the next
    plans

Later: Bilka comparison, AI dish images, other MCP Apps hosts, other
households.

Open questions: servings per dish, the organic price premium cap, and
the score below which a dish is retired.
