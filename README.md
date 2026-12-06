# PointPal — development foundation v0.1

Approved design baseline: docs/FRD.md, DDD.md, HLD.md, LLD.md (unchanged). docs/openapi.yaml is the proposed API contract; Swagger is read-only. Only health and placeholder navigation are implemented. No authentication or business routes are exposed yet. Do not deploy or use real business data.

## Windows setup (PowerShell)
Extract into a new folder first; merge with existing project after backup. Requires Node 22.12+ (22.x), npm, Docker Desktop and Git.

```powershell
cd P:\projects\PointPal
docker compose up -d
cd backend
Copy-Item .env.example .env
npm install
npm run build
npm run indexes
npm start
```
In a second terminal:
```powershell
cd P:\projects\PointPal\frontend
npm install
npm start
```
Open http://localhost:4200, http://localhost:3000/api/docs and http://localhost:3000/api/v1/health. Local Mongo is unauthenticated and loopback-only; never expose it. Wait for replica set primary before index initialization. Health is liveness only, not DB readiness. Index initialization is explicit, development-only, non-destructive; verify indexes and add MongoDB validators before business services. Atlas is not configured.

## GitHub
Create or use an empty private repository. From project root: `git init -b main`, `git add .`, `git commit -m "Initialize PointPal foundation"`, `git remote add origin <YOUR_REPO_URL>`, `git push -u origin main`, `git switch -c develop`, `git push -u origin develop`. If repository already contains commits, clone it and merge files instead. Do not force push. CI builds both projects; switch to npm ci after committing generated lockfiles. No deployment workflow yet.

## Validation and limits
Dependency installation was blocked by registry DNS in the authoring environment. No Angular/Nest build, Docker startup, Mongo index execution or integration test was performed. API contract checked for local references and route coverage only; formal OpenAPI validator and contract tests pending. Models are structural drafts, not full business validators; tenant scoping, exact decimal serialization, state-dependent validation, immutability, transaction services, auth, tax and report logic remain unimplemented. API report/filter and return/refund details are proposed and need refinement; GST/accountant gates from FRD remain. Local dashboard reference unavailable; placeholder UI is not final. Versions are proposed ranges, not verified lockfiles. No GitHub push or AWS resources created. Angular Material dependency included but not yet used in placeholder UI.
