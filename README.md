# Madplan

Our family's weekly dinner planner. Claude plans 3 big, gluten-free, mostly vegetarian dinners plus the usual basics, and fills the Nemlig cart. We check the cart and pay on nemlig.com ourselves.

- **Claude** connects to this server as an MCP App. It writes the recipes and proposes the plan; the plan and history open as interactive views inside the chat.
- **The web view** at `plan.vektor.social` shows the same plan and history, and is where we approve products, approve the plan, fill the cart and rate weeks. It uses no LLM.
- **The gluten rule is code.** A product reaches the cart only if one of us approved that exact Nemlig product number, and the store does not label it as containing gluten. Claude can suggest products; it cannot approve them.

The full spec, including the decisions behind all this, is in [`docs/spec.md`](docs/spec.md). Where things stand and what to do next: [`docs/HANDOVER.md`](docs/HANDOVER.md).

## Layout

```
apps/server       Node + TypeScript, hexagonal
  src/domain        rules: gluten policy, dish cooldown, plan lifecycle, summary, staples (no dependencies)
  src/application   use cases (the only thing the adapters call)
  src/ports         interfaces: StorePort, repositories, identity, clock
  src/adapters
    driving/mcp       MCP tools + ui:// resources for Claude
    driving/http      Express: /mcp endpoint, /api for the web view, static files
    driven/nemlig     MCP client to the handle-mcp sidecar
    driven/postgres   repositories + migration runner
    driven/identity   bearer-token identity (MVP)
    driven/memory     in-memory adapters for tests and UI work
apps/web          React web view (Vite)
apps/mcp-ui       React views for the MCP App, built as single HTML files
packages/ui       shared React components and styles (Danish UI copy)
packages/contracts  view-model types shared by server and UIs
sidecar/handle-mcp  Docker image: pinned handle-mcp behind mcp-proxy
db/migrations     plain SQL, applied in order
deploy/cloudrun   Cloud Run service: two containers, max one instance
.github/workflows CI, deploy, nightly contract tests
```

## Run it locally

Needs Node 22.18 or newer (it runs TypeScript directly) and Docker.

```sh
npm install                     # then commit package-lock.json
npm test                        # domain + use-case tests, no database needed

# UI work with a fake store and in-memory data:
npm run dev:memory -w apps/server   # API on :8080, token "dev-token"
npm run dev:web                     # web view on :5173 → open http://localhost:5173/?t=dev-token

# The real thing, locally:
read "HANDLE_NEMLIG_EMAIL?Nemlig-email: "; read -s "HANDLE_NEMLIG_PASSWORD?Nemlig-kodeord: "; echo
HANDLE_NEMLIG_EMAIL=$HANDLE_NEMLIG_EMAIL HANDLE_NEMLIG_PASSWORD=$HANDLE_NEMLIG_PASSWORD \
  HANDLE_CONFIG_DIR=.local/nemlig uvx handle-mcp@1.12.1 login nemlig --from-env
unset HANDLE_NEMLIG_PASSWORD
mv .local/nemlig/nemlig.json .local/nemlig/session   # the session only, never the password
cp .env.example .env
docker compose up -d                # Postgres + handle-mcp sidecar on :8081
npm run migrate
npm run add-member -- --id nikolaj --name Nikolaj --base-url http://localhost:5173
npm run dev                         # server on :8080
```

Test the MCP endpoint from Claude Code before anything else:

```sh
claude mcp add --transport http madplan http://localhost:8080/mcp \
  --header "Authorization: Bearer <token from add-member>"
```

## Check before the first deploy

These could not be verified when the repo was scaffolded. Each has one place to fix.

- [x] **handle-mcp argument and field names.** Checked against v1.12.1 on 30 November 2026 (`apps/server/test/contract/tool-schemas.json`). The contract tests passed against the real Nemlig on 1 December 2026 (Actions > Nemlig check).
- [x] **Gluten data from Nemlig.** handle-mcp gives no allergens: only name, brand, size, category and an EAN when known. `mapping.ts` blocks gluten grains it finds in the name or category, but "kan indeholde spor af gluten" is never visible to the code. **Whoever approves a product checks its label on nemlig.com.**
- [x] **Where handle-mcp keeps the Nemlig login.** `login --from-env` writes the session to `nemlig.json`; the server reads it from `~/.config/handle-mcp/` and refuses it unless it is chmod 600, which the entrypoint does. It never rewrites a session file, and a nemlig session lasts about a year: then log in again and add a new version of the secret.
- [x] **mcp-proxy serves streamable HTTP at `/mcp`.** Tested with the adapter. handle-mcp v1.12.1 speaks stdio only; if it gains an HTTP transport, drop mcp-proxy.
- [x] **MCP Apps client API.** `apps/mcp-ui/src/bridge.ts` is the only file that uses `@modelcontextprotocol/ext-apps`. Checked against 1.7.5 on 30 November 2026.
- [ ] **App-only tools.** Approving products, approving the plan and filling the cart are marked app-only (`_meta.ui.visibility: ["app"]`), but are only registered when `MCP_APP_ONLY_TOOLS=true`. Leave it `false` until you have confirmed Claude hides them from the model. Until then those buttons link to the web view.
- [x] **Pin handle-mcp.** The sidecar Dockerfile pins v1.12.1. Bump it only after the contract tests pass.
- [ ] **Household settings.** `eatersPerDinner`, `servingsPerDish` and the organic price cap in `domain/types.ts` are placeholders.

## Deploy: Google Cloud Run + Neon

One Cloud Run service in `europe-north1` with two containers, Postgres on Neon's free plan, deployed by GitHub Actions on every push to `main`.

**1. Neon.** Create a project in an EU region and copy its connection string (with `sslmode=require`).

**2. Google Cloud** (a fresh project; replace `OWNER/madplan` with your GitHub repo):

```sh
export PROJECT_ID=madplan-$RANDOM REGION=europe-north1 REPO=OWNER/madplan
gcloud projects create $PROJECT_ID && gcloud config set project $PROJECT_ID
# link a billing account in the console, then set a budget alert at a low amount
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud artifacts repositories create madplan --repository-format=docker --location=$REGION

# Secrets
printf '%s' "$NEON_DATABASE_URL" | gcloud secrets create madplan-database-url --data-file=-
gcloud secrets create madplan-nemlig-session --data-file=.local/nemlig/session

# Runtime identity: reads the two secrets
gcloud iam service-accounts create madplan-runtime
for s in madplan-database-url madplan-nemlig-session; do
  gcloud secrets add-iam-policy-binding $s --role=roles/secretmanager.secretAccessor \
    --member=serviceAccount:madplan-runtime@$PROJECT_ID.iam.gserviceaccount.com
done

# Deploy identity for GitHub Actions, via Workload Identity Federation (no keys)
gcloud iam service-accounts create madplan-deploy
DEPLOY_SA=madplan-deploy@$PROJECT_ID.iam.gserviceaccount.com
for r in roles/run.admin roles/artifactregistry.writer roles/secretmanager.secretAccessor; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$DEPLOY_SA --role=$r
done
gcloud iam service-accounts add-iam-policy-binding madplan-runtime@$PROJECT_ID.iam.gserviceaccount.com \
  --member=serviceAccount:$DEPLOY_SA --role=roles/iam.serviceAccountUser
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github --location=global \
  --workload-identity-pool=github --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
  --attribute-condition="assertion.repository=='$REPO'"
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding $DEPLOY_SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
```

**3. GitHub repository variables** (Settings → Secrets and variables → Actions → Variables):

| Variable | Value |
| --- | --- |
| `GCP_PROJECT_ID` | your project id |
| `GCP_REGION` | `europe-north1` |
| `GCP_WIF_PROVIDER` | `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/github` |
| `GCP_DEPLOY_SA` | `madplan-deploy@<PROJECT_ID>.iam.gserviceaccount.com` |
| `DOMAIN` | `plan.vektor.social` |
| `HANDLE_MCP_REF` | optional: a handle-mcp commit SHA to try instead of the pinned one |

No secrets are stored in GitHub.

**4. Push to `main`.** The pipeline runs tests (the gluten tests block a bad merge), builds both images, applies migrations to Neon, and deploys a new revision.

**5. Members.** Once, from your machine: `DATABASE_URL=<neon url> npm run add-member -- --id nikolaj --name Nikolaj`, and again for your wife. Each gets a private web view link.

**6. Domain.** Map `plan.vektor.social` to the service and add the DNS records it prints:

```sh
gcloud beta run domain-mappings create --service=madplan --domain=plan.vektor.social --region=$REGION
```

If domain mapping isn't available in `europe-north1`, either deploy to a region that has it (e.g. `europe-west1`) or put a load balancer in front.

## Identity

The MVP uses one long random bearer token per member, stored hashed. That covers the web view (token in the private link) and testing the MCP endpoint from Claude Code with a header.

**A claude.ai custom connector needs OAuth.** Before adding `https://plan.vektor.social/mcp` as a connector in the Claude app, add an OAuth adapter behind `IdentityPort` (MCP authorization: protected-resource metadata plus an authorization server, e.g. Google sign-in restricted to your two accounts). Until then, the MCP endpoint is only usable from Claude Code or Claude Desktop with a header.

## Where the gluten rule is enforced

1. `domain/gluten-policy.ts`: the rule itself, with tests.
2. `domain/plan.ts`: a plan with any unapproved line cannot be approved.
3. `application/meal-planner.ts` `fillCart`: checked again right before the store call.
4. Products from past orders are offered for review, never approved automatically. Past orders include things like biscuits and sweets whose names don't say whether they're the gluten-free version.

## Not done yet

- OAuth for the claude.ai connector (above).
- Bilka: a second `StorePort` adapter plus matching approved Nemlig products to Bilka by EAN.
- AI dish images: `ImagePort` is in the spec; the UI uses simple line icons for now.
- Household settings UI: the config lives in the `households` table.
