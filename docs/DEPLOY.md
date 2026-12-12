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

## Local development

Install dependencies and copy the local-only vars template. Replace `PEPPER` with a private local value; do not reuse the production pepper.

**Bash:**

```bash
npm ci
if [ ! -e apps/api/.dev.vars ]; then cp apps/api/.dev.vars.example apps/api/.dev.vars; fi
# Edit apps/api/.dev.vars and replace PEPPER with a local-only value.
npm run db:migrate:local
PEPPER="$(sed -n 's/^PEPPER=//p' apps/api/.dev.vars)"
export PEPPER
npm run admin:local -- --login-id local-admin --name "Local Administrator" --generate-password
unset PEPPER
npx wrangler d1 execute veer-academy-db-prod --local --file=create-admin.sql --config apps/api/wrangler.jsonc --env production
rm -- create-admin.sql
npm run dev:all
```

**PowerShell:**

```powershell
npm ci
if (-not (Test-Path apps/api/.dev.vars)) { Copy-Item apps/api/.dev.vars.example apps/api/.dev.vars }
# Edit apps/api/.dev.vars and replace PEPPER with a local-only value.
npm run db:migrate:local
$pepperLine = Get-Content apps/api/.dev.vars | Where-Object { $_ -match '^PEPPER=' } | Select-Object -First 1
$env:PEPPER = $pepperLine.Substring('PEPPER='.Length)
npm run admin:local -- --login-id local-admin --name "Local Administrator" --generate-password
if ($LASTEXITCODE -ne 0) { throw "Local admin bootstrap failed" }
Remove-Item Env:\PEPPER
npx wrangler d1 execute veer-academy-db-prod --local --file=create-admin.sql --config apps/api/wrangler.jsonc --env production
if ($LASTEXITCODE -ne 0) { throw "Local D1 admin insert failed" }
Remove-Item -LiteralPath .\create-admin.sql
npm run dev:all
```

The bootstrap command prints its generated temporary password once. `npm run dev:all` starts Vite on port 5173 and the local Academy Worker on port 8787; after Prime local setup, it also starts the isolated Prime Worker on port 8788. Vite proxies `/api` to Academy and `/prime-api` to Prime, so both portal choices use the same login page while keeping their databases separate. Local Workers accept the Vite origin for mutation requests. Vite uses strict port binding so it will not silently move to a different origin. Every Wrangler invocation above uses `--local`; it does not deploy or access remote resources.

## Prime paper connector prerequisites

The current Wrangler configuration is the single academy deployment. Do not set `APP_MODE=prime` on it and do not point a Prime portal at the academy D1 database. Prime mode requires a separately approved Worker deployment and isolated D1 database; those resources and a Prime domain are not defined or provisioned by this repository.

For a local-only alternative while Prime production infrastructure is unavailable, run `npm run prime:local:setup` once, then `npm run prime:local`. Academy and Prime sign in from the same Academy login page at `http://localhost:5173`; choose the portal there. The Academy API uses port 8787, while Prime uses its isolated local D1 and API on port 8788. Setup prints a one-time temporary Prime login; change the password at first sign-in. This local setup is not public and must not be used as a production deployment.

Before enabling the workflow, apply migrations `0021_prime_exam_connectors.sql`, `0022_academy_connector_invitations.sql`, `0023_academy_profile_code.sql`, `0024_shorten_academy_code.sql`, and `0025_shorten_academy_code_again.sql` to every academy database and the separately provisioned Prime database. The migrations assign each academy profile a permanent 12-character random code; it is an identifier, not a credential. Configure a distinct random `ACADEMY_CONNECTOR_TOKEN` secret on every academy Worker and ensure its `APP_ORIGIN` is its HTTPS `*.primesolutions.app` origin. An academy admin generates a separate 30-minute one-time enrollment code from Academy Profile; a Prime user enters that code under **PRIME → Academy Connectors**. The Prime Worker claims the code server-to-server and encrypts the persistent connector token at rest. Configure `APP_MODE=prime` and a private `CONNECTOR_ENCRYPTION_KEY` secret only on the Prime Worker. Never reuse the academy database, connector token, or password pepper as the Prime portal's secret material. Generate the Prime login SQL with `npm run prime:user-sql -- --login-id <id> --name <name> --generate-password`; apply it only to the isolated Prime database after its migrations are installed. Production provisioning and deployment remain manual and require owner approval.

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

4. Export the production D1 database before applying migrations, then apply all pending production migrations (including `0001_counters.sql` through `0010_production_hardening.sql`):

   ```sh
   npm run backup:d1
   npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
   ```

5. Confirm that the Worker custom domain is exactly `shauryaacademy.primesolutions.app`. Do not add a wildcard route or modify unrelated DNS records.

6. In the Cloudflare dashboard, verify the `veer-academy-files-prod` R2 bucket has public access disabled, no `r2.dev` URL, and no public custom domain. The application serves files through authorized Worker routes; never make the bucket public.

## B2a master-data migration

After reviewing the migration, apply migration `0003_master_data.sql` to the production D1 database with this pinned command. It applies any earlier unapplied migrations first as required by Wrangler:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

This migration creates the courses, trainers, batches, students, notices, facilities, and timetable tables. Do not run this command from the assistant; run it yourself when ready to update production.

## B3 admissions migration

After reviewing `0004_admissions.sql`, apply pending production migrations yourself with this pinned command. It applies any earlier unapplied migrations as required by Wrangler. Do not run it from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0004_admissions.sql` adds the admissions and fee-plan tables and initializes the admission-code counter.

## B4 attendance migration

After reviewing `0005_attendance.sql`, apply pending production migrations yourself with this pinned command. It applies any earlier unapplied migrations as required by Wrangler. Do not run it from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0005_attendance.sql` adds attendance records with unique student/date rows and the batch/date and student/date indexes.

## B5 fees and payments migration

After reviewing `0006_fees_payments.sql`, apply pending production migrations yourself with this pinned command. It applies any earlier unapplied migrations as required by Wrangler. Do not run this command from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0006_fees_payments.sql` adds payment records, receipt and idempotency uniqueness, the payment indexes, and status/amount integrity checks. The command above targets only the production D1 database. Do not run it against staging.

## B6 files and notes migration

After reviewing `0007_files_notes.sql`, apply pending production migrations yourself with this pinned command. It applies any earlier unapplied migrations as required by Wrangler. Do not run this command from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0007_files_notes.sql` adds file metadata and notes. Before relying on uploads, verify in the Cloudflare dashboard that `veer-academy-files-prod` remains private, with public access disabled and no `r2.dev` URL or public custom domain.

## B7 exams, attempts, and results migration

After reviewing `0008_exams_results.sql`, apply pending production migrations yourself with this pinned command. It targets only `veer-academy-db-prod` using the production config/environment. Do not run this command from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0008_exams_results.sql` adds exam schedules and batch assignments, question sets, unique student attempts, saved answers, and publishable results with indexes and foreign keys. Do not apply it to staging.

## B8 ground management migration

After reviewing `0009_ground_management.sql`, apply pending production migrations yourself with this pinned command. It targets only `veer-academy-db-prod` using the production config/environment. Do not run this command from the assistant:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

Migration `0009_ground_management.sql` adds ground logs with student/date uniqueness and batch/date and student/date indexes, plus the singleton ground-target row seeded with unset values. Do not apply it to staging.

## B9a production hardening migration

Migration `0010_production_hardening.sql` adds the D1-backed rate-limit table and its cleanup index. First make a manual export with `npm run backup:d1`, then review and apply pending production migrations yourself with the pinned command below. This targets only `veer-academy-db-prod`; do not run it from the assistant and do not use staging:

```sh
npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
```

After applying migrations, deploy using `npm run deploy:production`, then run `SMOKE_LOGIN` and `SMOKE_PASSWORD` through `npm run smoke -- https://shauryaacademy.primesolutions.app`. The smoke script changes no academy records but login/logout create and remove a session and auth audit entries. See [RUNBOOK.md](./RUNBOOK.md) for recovery, backups, logs, and rollback.

`npm run backup:d1` is an explicit user-invoked script; it exports only the production database to ignored `backups/<timestamp>.sql`. It does not run automatically. `npm run admin:reset-sql -- --login-id <existing-admin-login>` creates ignored `reset-admin-password.sql`; apply it only after review using a pinned Wrangler command. `npm run smoke -- <baseUrl>` runs the read-only health, branding, login, session, dashboard, and logout checks.

## Production admin bootstrap

Run these steps after the production D1 database and `PEPPER` Worker secret are configured. The local `PEPPER` value used by the script must exactly match the production secret; enter it only into the local prompt/environment and never commit or paste it into source files. The script creates an ignored `create-admin.sql` file containing one admin-user `INSERT`. By default it asks for the password without echoing input; add `--generate-password` to generate and print a one-time temporary password instead.

If you still need to create or rotate the secret, generate at least 32 random bytes and set the Worker secret with the pinned command. Keep the generated value private:

**Bash (Node.js):**

```bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
npx wrangler secret put PEPPER --config apps/api/wrangler.jsonc --env production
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
npx wrangler secret put PEPPER --config apps/api/wrangler.jsonc --env production
```

1. Apply pending migrations with the pinned production config:

   ```sh
   npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
   ```

2. Set `PEPPER` in the local process and run the script.

   **Bash:**

   ```bash
   read -rsp 'Production PEPPER: ' PEPPER
   printf '\n'
   export PEPPER
   node --experimental-strip-types apps/api/scripts/create-admin.ts --login-id admin@shauryaacademy.example --name "Academy Administrator"
   unset PEPPER
   ```

   **PowerShell:**

   ```powershell
   $securePepper = Read-Host "Production PEPPER" -AsSecureString
   $pepperPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePepper)
   try {
     $env:PEPPER = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pepperPointer)
     node --experimental-strip-types apps/api/scripts/create-admin.ts --login-id "admin@shauryaacademy.example" --name "Academy Administrator"
     if ($LASTEXITCODE -ne 0) { throw "Admin bootstrap script failed" }
   } finally {
     Remove-Item Env:\PEPPER -ErrorAction SilentlyContinue
     [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pepperPointer)
   }
   ```

   To have the script generate a one-time password, append `--generate-password` to the Node command. Save the printed value securely; it is not recoverable from the database.

3. Execute the generated SQL against only the production database:

   ```sh
   npx wrangler d1 execute veer-academy-db-prod --remote --file=create-admin.sql --config apps/api/wrangler.jsonc --env production
   ```

4. Delete the SQL file after successful execution.

   **Bash:**

   ```bash
   rm -- create-admin.sql
   ```

   **PowerShell:**

   ```powershell
   Remove-Item -LiteralPath .\create-admin.sql
   ```

5. Deploy the production Worker:

   ```sh
   npm run deploy:production
   ```

Workers Paid is required for production login. Do not use the Free plan for this authentication workload.
