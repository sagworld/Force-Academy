# Production runbook

All Wrangler commands below are user-run. Use only `veer-academy-*` resources, `--config apps/api/wrangler.jsonc`, and `--env production`. Do not deploy to or run commands against staging.

## Deploy order

1. Confirm the production hostname and Worker Paid plan.
2. Export the current D1 database before applying any migration:

   ```sh
   npm run backup:d1
   ```

   This invokes the pinned Wrangler export for `veer-academy-db-prod` and writes `backups/<timestamp>.sql`. The directory is ignored by git.
3. Apply pending migrations:

   ```sh
   npx wrangler d1 migrations apply veer-academy-db-prod --remote --config apps/api/wrangler.jsonc --env production
   ```
4. Deploy the Worker and web assets:

   ```sh
   npm run deploy:production
   ```
5. Run the smoke check:

   ```sh
   SMOKE_LOGIN='admin-login' SMOKE_PASSWORD='temporary-password' npm run smoke -- https://shauryaacademy.primesolutions.app
   ```

   The script checks health, public branding, login, `/auth/me`, dashboard, and logout. It changes no academy records, but login/logout necessarily create and remove a session and auth audit entries. Do not use a real user's password in shell history or shared logs.

## D1 rollback with Time Travel

Time Travel is available within the retention period for the account plan. First request the current bookmark:

```sh
npx wrangler d1 time-travel info veer-academy-db-prod --config apps/api/wrangler.jsonc --env production
```

Copy the bookmark printed by Wrangler and record it securely. To inspect a past point first, request its bookmark using a UTC RFC3339 timestamp:

```sh
npx wrangler d1 time-travel info veer-academy-db-prod --timestamp="2026-12-06T12:00:00+00:00" --config apps/api/wrangler.jsonc --env production
```

Restoring is destructive and replaces the live D1 contents. Confirm the target time and take a fresh export before restoring. Then run the exact restore command with the chosen bookmark:

```sh
npx wrangler d1 time-travel restore veer-academy-db-prod --bookmark=<bookmark> --config apps/api/wrangler.jsonc --env production
```

Wrangler prints a previous bookmark after restoring; retain it to undo the restore if needed. Recheck the application and migration state before redeploying.

## Admin password recovery

Keep the production `PEPPER` in a password manager. On a trusted machine, set it only in the current process and generate SQL for an existing admin:

```sh
node --experimental-strip-types apps/api/scripts/reset-admin-password.ts --login-id admin@example.test --generate-password
```

The script writes ignored `reset-admin-password.sql`, hashes a new password with `PEPPER`, sets `must_change_password = 1`, clears failed attempts and lockout, and deletes that admin's sessions. It prints a generated temporary password once. Apply the reviewed SQL only with:

```sh
npx wrangler d1 execute veer-academy-db-prod --remote --file=reset-admin-password.sql --config apps/api/wrangler.jsonc --env production
```

Share the temporary password through a private channel, require the admin to change it, and delete the generated SQL file after successful execution.

## Disable a user

For a linked student or trainer, archive their record in the admin interface; this disables the linked login and removes its sessions. To disable a standalone login, prepare an ignored `disable-user.sql` containing the following with the exact login ID:

```sql
UPDATE users
SET status = 'disabled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE login_id = 'login-id@example.test';

DELETE FROM sessions
WHERE user_id = (SELECT id FROM users WHERE login_id = 'login-id@example.test');
```

Review the login ID and run:

```sh
npx wrangler d1 execute veer-academy-db-prod --remote --file=disable-user.sql --config apps/api/wrangler.jsonc --env production
```

`disable-user.sql` is git-ignored. Do not disable the last usable admin account.

## PEPPER handling

Never put `PEPPER` in `wrangler.jsonc`, `.dev.vars.example`, or committed files. Store the production value in a password manager and set it as a Worker secret. Changing it makes every existing password hash unverifiable; all accounts would need password resets. Avoid rotating it. If compromise makes rotation unavoidable, plan a reset for every account before changing the secret and ensure access to a bootstrap admin remains available.

## Suspicious login or leaked credential

Disable the affected account and delete its sessions immediately. Reset the password through the admin flow or the recovery procedure above, and inform the account owner through a trusted channel. Review recent login audit rows in D1:

```sql
SELECT action, ip, at
FROM audit_log
WHERE entity = 'auth'
ORDER BY at DESC
LIMIT 100;
```

Treat IP addresses and login identifiers as private information. If a password was reused elsewhere, change it there too. If a Cloudflare token or other service credential leaked, revoke and replace that credential in the relevant dashboard; do not share it in chat or commit it.

## R2 file copies

R2 objects are **not included** in the D1 export or backed up automatically. Keep the bucket private. For a manual copy, first list active object keys from D1 using the pinned production command:

```sh
npx wrangler d1 execute veer-academy-db-prod --remote --command="SELECT r2_key FROM files WHERE status = 'active';" --config apps/api/wrangler.jsonc --env production
```

Create a protected local destination under ignored `backups/`, then download each object key individually:

```sh
npx wrangler r2 object get veer-academy-files-prod/<object-key> --file=backups/r2/<local-file-name> --config apps/api/wrangler.jsonc --env production
```

Keep downloaded files private; object keys and filenames may identify academy records. Verify that every required object was copied.

## Logs, CPU, and plan usage

- In Cloudflare, open **Workers & Pages → veer-academy-prod → Logs/Observability** to inspect structured request logs and exceptions. Request logs contain request ID, method, pathname, status, duration, and user ID; 500 entries also contain error name/message.
- Check the Worker analytics/metrics page for CPU time, request volume, errors, and scheduled invocations.
- Check the D1 database metrics for rows read and written, query volume, storage, and Time Travel retention.
- Watch the Workers plan's request/CPU quotas and the D1 plan limits for rows read/written and database size. Review current plan limits in the Cloudflare dashboard; quotas may change.

## Manual script side effects

`npm run backup:d1` performs a remote export only when explicitly invoked. `npm run smoke -- <baseUrl>` authenticates and logs out, so it creates/removes a session and auth audit entries but never changes academy records. Neither script is run automatically.
