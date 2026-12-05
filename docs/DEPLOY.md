# Deployment

## Isolation requirements

- Provision only `veer-academy-db-stg`, `veer-academy-files-stg`, `veer-academy-stg`, `veer-academy-db-prod`, `veer-academy-files-prod`, and `veer-academy-prod`.
- The proposed exact custom domains are `shauryaacademy-stg.primesolutions.app` (staging) and `shauryaacademy.primesolutions.app` (production). Confirm these hostnames before deploying. The Worker config attaches only these exact hosts; it contains no wildcard or zone-wide route.
- The only Worker bindings are D1 `DB`, R2 `FILES`, and static assets `ASSETS`. No KV, Queues, services, Durable Objects, or rate-limit bindings are configured.
- **Never run unpinned Wrangler commands.** Every Wrangler command must include `--config apps/api/wrangler.jsonc --env <environment>`. Do not run Wrangler list commands.
- Do not change DNS or provision resources for any other project. The custom domain is configured on the corresponding Worker; deploying applies that exact custom domain.
- Use separate D1 IDs and R2 bucket names for staging and production. Never invent or reuse database IDs.

Workers Free allows 10 ms CPU per request and 50 D1 queries per request. Free-plan quotas are shared account-wide with your other Cloudflare projects.

The GitHub workflow runs validation on pull requests and has a separate manual `workflow_dispatch` job for staging only. If you enable that job, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as protected `staging` environment secrets. No workflow deploys to production.

## Staging

1. Install dependencies from the repository root:

   ```sh
   npm ci
   ```

2. Create only the staging D1 database and R2 bucket:

   ```sh
   npx wrangler d1 create veer-academy-db-stg --config apps/api/wrangler.jsonc --env staging
   npx wrangler r2 bucket create veer-academy-files-stg --config apps/api/wrangler.jsonc --env staging
   ```

3. Copy the D1 ID returned by the create command into `env.staging.d1_databases[0].database_id` in `apps/api/wrangler.jsonc`, replacing `REPLACE_AFTER_CREATE`. Do not put that ID in production.

4. Apply the staging migrations:

   ```sh
   npx wrangler d1 migrations apply veer-academy-db-stg --remote --config apps/api/wrangler.jsonc --env staging
   ```

5. Build and deploy staging (the script builds the web app, then deploys with the pinned config and environment):

   ```sh
   npm run deploy:staging
   ```

6. Confirm in the Worker settings that the only custom domain is `shauryaacademy-stg.primesolutions.app`. The config declares this exact host as a custom domain; do not add a wildcard or create unrelated DNS records.

## Production

1. After verifying staging and confirming the production hostname, create only the production D1 database and R2 bucket:

   ```sh
   npx wrangler d1 create veer-academy-db-prod --config apps/api/wrangler.jsonc --env production
   npx wrangler r2 bucket create veer-academy-files-prod --config apps/api/wrangler.jsonc --env production
   ```

2. Copy the production D1 ID into `env.production.d1_databases[0].database_id` in `apps/api/wrangler.jsonc`, replacing the placeholder. Verify it differs from the staging ID.

3. Apply the production migrations:

   ```sh
   npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
   ```

4. Build and deploy the production Worker:

   ```sh
   npm run build:web
   npx wrangler deploy --config apps/api/wrangler.jsonc --env production
   ```

5. Confirm in the Worker settings that the only custom domain is `shauryaacademy.primesolutions.app`. Do not add a wildcard route or modify any other DNS records.
