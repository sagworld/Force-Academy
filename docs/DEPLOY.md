# Deployment

## Isolation requirements

- Only use resources named `veer-academy-*`. Production resources are `veer-academy-prod`, `veer-academy-db-prod`, and `veer-academy-files-prod`.
- The production custom domain is `shauryaacademy.primesolutions.app`. Confirm it before deploying. The Worker config contains this exact custom domain only; it has no wildcard or zone-wide route.
- The staging config block remains for isolation checks but is unused. Do not create staging resources, deploy staging, or run staging Wrangler commands.
- The only Worker bindings are D1 `DB`, R2 `FILES`, and static assets `ASSETS`. No KV, Queues, services, Durable Objects, or rate-limit bindings are configured.
- **Never run unpinned Wrangler commands.** Every Wrangler command must include `--config apps/api/wrangler.jsonc --env production`. Do not run Wrangler list commands.
- Do not change DNS or provision resources for any other project. Do not invent or reuse D1 IDs.

Workers Free allows 10 ms CPU per request and 50 D1 queries per request. Free-plan quotas are shared account-wide with your other Cloudflare projects.

The GitHub workflow validates pull requests. Production deployment is manual only: trigger `workflow_dispatch` and set `confirm_production` to `true`. Configure `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as protected `production` environment secrets for that job. Nothing deploys automatically.

## One-time production setup

1. Install dependencies from the repository root:

   ```sh
   npm ci
   ```

2. Create only the production D1 database and R2 bucket:

   ```sh
   npx wrangler d1 create veer-academy-db-prod --config apps/api/wrangler.jsonc --env production
   npx wrangler r2 bucket create veer-academy-files-prod --config apps/api/wrangler.jsonc --env production
   ```

3. Copy the D1 ID returned by the create command into `env.production.d1_databases[0].database_id` in `apps/api/wrangler.jsonc`, replacing `REPLACE_AFTER_CREATE`. Never put the production ID in the unused staging block.

4. Apply the production migration:

   ```sh
   npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
   ```

5. Confirm that the Worker custom domain is exactly `shauryaacademy.primesolutions.app`. Do not add a wildcard route or modify unrelated DNS records.

## Temporary B1a password-hash CPU measurement

The benchmark route is temporary and will be removed in B1b. It is currently disabled in production after the initial 20-call run. To repeat the measurement before B1b, first add `ENABLE_BENCH: "true"` to the production `vars`, then deploy. Store a strong, unique pepper as a Worker secret; never put the pepper in source code or `vars`. Generate 32 cryptographically random bytes (256 bits) and base64-encode them:

**Bash (requires Node.js):**

```bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
```

**PowerShell:**

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
  $rng.GetBytes($bytes)
  [Convert]::ToBase64String($bytes)
} finally {
  [Array]::Clear($bytes, 0, $bytes.Length)
  $rng.Dispose()
}
```

Copy the generated value directly into the Wrangler secret prompt. Do not save it in the repository or shell history.

1. Set the production secret:

   ```sh
   npx wrangler secret put PEPPER --config apps/api/wrangler.jsonc --env production
   ```

2. Deploy production manually:

   ```sh
   npm run deploy:production
   ```

3. Send 20 sequential POST requests. Each command prints the HTTP status for each invocation.

   **Bash:**

   ```bash
   for i in $(seq 1 20); do
     status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
       --request POST \
       --header 'Origin: https://shauryaacademy.primesolutions.app' \
       'https://shauryaacademy.primesolutions.app/api/v1/_bench/hash')
     printf '%02d HTTP %s\n' "$i" "$status"
   done
   ```

   **PowerShell:**

   ```powershell
   for ($i = 1; $i -le 20; $i++) {
     $status = & curl.exe --silent --show-error --output NUL --write-out "%{http_code}" `
       --request POST `
       --header "Origin: https://shauryaacademy.primesolutions.app" `
       "https://shauryaacademy.primesolutions.app/api/v1/_bench/hash"
     if ($LASTEXITCODE -ne 0) { throw "curl.exe failed on request $i" }
     Write-Output ("{0:D2} HTTP {1}" -f $i, $status)
   }
   ```

4. To inspect CPU, open **Cloudflare dashboard → Workers & Pages → veer-academy-prod → Metrics** and read **CPU Time per execution**. The chart reports per-execution CPU time distributions/quantiles. In **Observability → Logs**, filter invocation logs for `POST /api/v1/_bench/hash` and correlate the calls with the chart/time window; logs show invocation details, while the CPU chart is the CPU measurement. A request over the Workers Free 10 ms CPU limit may fail with an exceeded-resources response instead of returning 200.

`PEPPER` is not a Wrangler var; set it with the pinned secret command above. The benchmark handler returns an internal error if the secret is missing and does not expose the cause.

After collecting measurements, remove the `ENABLE_BENCH` entry from the production `vars` in `apps/api/wrangler.jsonc` and redeploy with `npm run deploy:production` to make the route return JSON 404 while B1b is pending. The route and its flag are removed permanently in B1b.
