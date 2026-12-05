# Veer Academy — Backend Master Plan v1

**How to use:** give this file to Claude and say 'Write the prompt for Phase B3'. It holds everything needed to write any phase prompt. If a decision changes, edit the relevant section and add a line to the Decision log (section 15).

**Status:** frontend refactor (phases 0–5) done. Backend not started. Target: Cloudflare for frontend and backend, on a new isolated subdomain.

## 1. Locked decisions

| Area | Decision |
| --- | --- |
| Hosting | One Cloudflare Worker per environment serves the React build (static assets) and the API under /api/v1. Same origin: no CORS, host-only cookies. |
| Hostnames | prod `academy.<domain>`, staging `academy-stg.<domain>` (final names TBD). Exact custom domains only, never wildcard routes. |
| Backend stack | TypeScript, Hono, Zod validation, Drizzle ORM. |
| Database | Cloudflare D1 (SQLite). A NEW database per environment. SQL migrations kept in the repo. |
| Files | Cloudflare R2. A NEW private bucket per environment, reached only through a Worker binding. |
| Auth | Server-side sessions in D1, opaque token in a \_\_Host- cookie. Passwords: PBKDF2-SHA256 (100k iterations, the Workers maximum) + per-user salt + pepper secret. |
| Tenancy | One academy per deployment. No academy\_id column for now. |
| IDs | Prefixed ULIDs (stu\_01H...). PRN, receipt number and admission code are separate unique columns. |
| Money | Integer paise. Never formatted strings. |
| Dates | Calendar dates as YYYY-MM-DD in Asia/Kolkata. Timestamps in UTC ISO-8601. |
| Deletes | Soft delete (archived\_at) for students, trainers, batches, courses, exams. Payments are voided, never deleted. Notices and notes are hard-deleted (a note deletes its file). |
| API style | /api/v1, JSON, PUT updates editable fields (partial allowed), flat query params. |
| Plan | Workers Paid recommended (CPU for password hashing, higher D1/R2 limits). Confirm the account plan. |

## 2. Isolation rules (mandatory in every phase prompt)

The Cloudflare account already hosts other projects. Nothing here may read, write or change them.

1. **Own resources only.** New Worker, D1 and R2 per environment, named `veer-academy-<thing>-<env>`: `veer-academy-prod`, `veer-academy-db-prod`, `veer-academy-files-prod`, and the same with `-stg`. The wrangler config references only these. Never give Copilot IDs, names or tokens of other projects' D1, R2 or Workers.
2. **Own hostname only.** Bind exactly one custom domain per environment. No zone-wide or wildcard routes (`*.domain/*`, `domain/*`). Never edit DNS records of other subdomains.
3. **Host-only cookies.** Cookie name `__Host-vasid`: Secure, HttpOnly, Path=/, and NO Domain attribute. The browser then sends it only to this exact subdomain, and sibling subdomains cannot overwrite it.
4. **Own secrets.** PEPPER and any other secret set per environment with `wrangler secret put`, unique values, never copied from another project.
5. **No cross-project bindings.** No service bindings, shared KV, Queues or rate-limit namespaces. Login throttling uses D1 (section 6), so no shared namespace is needed.
6. **No CORS.** Same origin only. If ever needed, allow one exact origin, never `*` with credentials.
7. **R2 stays private.** No public bucket access, no r2.dev URL, no custom domain on the bucket. All reads go through authorized Worker routes.
8. **Sibling-subdomain threat.** All subdomains of one domain are same-site, so SameSite cookies do not stop a compromised sibling project. Therefore every non-GET request must have an Origin header exactly equal to this app's origin, and the Worker sends a strict CSP and HSTS (max-age only, no includeSubDomains or preload).
9. **Deploy safety.** Always run wrangler with an explicit `--config apps/api/wrangler.jsonc --env <env>`. Migrations go to staging first. Cloudflare API tokens cannot be limited to one D1 or R2 resource, so the CI token is used only by this repo, and nobody runs commands against the account without the pinned config.
10. **Logging.** Workers Logs on for this Worker only. Never log passwords, tokens, cookie values or full request bodies.

## 3. Architecture

```
Browser  https://academy.<domain>   (same origin)
   |
   v
Cloudflare Worker veer-academy-<env>
   |-- static assets (React build, SPA fallback)      any path not under /api
   |-- /api/v1/*  Hono app
   |     middleware: security headers > request id > Origin check > session > route
   |     route > service > repo > D1  (veer-academy-db-<env>)
   |                          \> R2  (veer-academy-files-<env>) via FILES binding
   '-- scheduled (cron): purge expired sessions, finalize overdue exam attempts, sweep orphan files
```

| Binding | Purpose |
| --- | --- |
| DB | D1 database for this environment |
| FILES | R2 bucket for this environment |
| ASSETS | Static assets from apps/web/dist, SPA fallback on, Worker runs first for /api/\* |
| PEPPER | Secret for password hashing |
| APP\_ORIGIN, TIMEZONE | Vars: exact origin for the Origin check, Asia/Kolkata |

Repo layout:

```
veer-academy/
  apps/web/              existing React app (Vite)
  apps/api/
    wrangler.jsonc       bindings above, env staging and production
    src/index.ts         Hono app, headers, error handler
    src/modules/<feature>/  routes.ts  service.ts  repo.ts  schema.ts (Zod)  policy.ts
    src/shared/          auth, db, errors, ids, money, dates, audit, files, pagination
    migrations/          numbered .sql (drizzle-kit)
    scripts/             create-admin.ts, import-legacy.ts
  docs/                  this plan + the 9 frontend docs
```

**Layering rules:** routes validate (Zod) and call a service. The service holds business rules. Only repo files write SQL. policy.ts turns the current user into a scope predicate (teacher: batches where trainer\_id is their own; student: their own student\_id and batch\_id). Every list and get goes through it. Authorization never trusts a client-sent role.

**D1 constraints that shape the code:**

- No interactive transactions. Multi-step writes use `db.batch([...])`, which is atomic. When a number is needed first (PRN, receipt), allocate it with one atomic counter statement, then run the batch. Gaps in numbering are fine; duplicates are not (unique constraints).
- Counter pattern: `INSERT INTO counters(key,value) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET value=value+1 RETURNING value`.
- Max 100 bound parameters per statement: no big multi-row INSERT, use one statement per row inside a batch, in chunks.
- Foreign keys are enforced. Row limit about 2 MB. JSON is stored as TEXT.

## 4. Conventions

- Base path `/api/v1`, plural kebab-case resources.
- List: `GET /x?page=1&pageSize=20&search=&sort=field:asc&status=&batchId=`. pageSize max 100. Response `{ data: [], meta: { total, page, pageSize } }`.
- Single: `{ data: {} }`. Create returns 201 with `{ data }`. Delete returns 204.
- Errors: flat `{ code, message, details?, requestId }`. Codes: VALIDATION\_ERROR 400, UNAUTHENTICATED 401, FORBIDDEN 403, NOT\_FOUND 404, CONFLICT 409, RATE\_LIMITED 429, INTERNAL 500. Out-of-scope records return 404, not 403, so existence is not leaked.
- DTO fields camelCase, DB columns snake\_case, mapping only in repo/mappers. Relations use ids: courseId, batchId, trainerId, studentId, examId.
- Every table has id, created\_at, updated\_at, plus archived\_at where soft-deletable.
- Zod schema per endpoint: reject unknown fields, trim strings, set max lengths.
- Audit log for: login success and failure, password change and reset, admission decisions, payment create and void, deletes and archives, attendance edits to past dates, result publication, user changes.
- Idempotency: batch-save endpoints (attendance, ground log) are upserts. Payment create accepts an optional `Idempotency-Key` header, stored unique on the payment row.

## 5. Data model (D1)

| Table | Key columns | Constraints and notes |
| --- | --- | --- |
| users | id, role, login\_id, password\_hash, must\_change\_password, status, student\_id?, trainer\_id?, failed\_attempts, locked\_until | login\_id unique lowercase. Teacher has trainer\_id, student has student\_id. |
| sessions | id, token\_hash, user\_id, created\_at, last\_seen\_at, expires\_at | idle 8h, absolute 7d |
| academy\_profile | id=1, name, subtitle, address, phone, email, logo\_file\_id, fee\_qr\_file\_id, settings (JSON) | singleton. settings holds result label thresholds. |
| counters | key, value | keys like prn:2026, receipt:202612 |
| courses | id, name, default\_fee\_paise, status | name unique |
| trainers | id, name, email, phone, specialization, role\_title, status, color | email unique, needed for login |
| batches | id, name, course\_id, trainer\_id, schedule\_text, status, fee\_paise | FKs. Name unique among active. |
| students | id, prn, name, email, phone, parent\_phone, course\_id, batch\_id, status, photo\_file\_id, joined\_on | prn unique. status Active or Inactive. |
| admissions | id, code, name, phone, email, parent\_phone, course\_id, batch\_id?, course\_fee\_paise, status, applied\_on, student\_id?, decided\_by, decided\_at | status New, Reviewing, Approved, Not Approved |
| timetable\_entries | id, title, activity\_type, batch\_id, trainer\_id, day\_of\_week, start\_time, end\_time, location, status | status Scheduled or Cancelled |
| attendance | id, student\_id, batch\_id, date, status, marked\_by, marked\_at | UNIQUE(student\_id, date). Present, Absent, Late, Leave. |
| fee\_plans | student\_id (PK), total\_paise, updated\_by | one plan per student |
| payments | id, student\_id, receipt\_no, amount\_paise, status, paid\_on, method, description, balance\_after\_paise, idempotency\_key, created\_by | receipt\_no unique. Paid, Pending, Overdue, Void. |
| notices | id, title, description, audience\_type (all or batch), batch\_id?, status, published\_on, created\_by | status Published or Draft |
| notes | id, title, subject, description, status, file\_id?, created\_by | status Published or Draft |
| files | id, r2\_key, original\_name, mime, size\_bytes, sha256, purpose, uploaded\_by, status | see section 9 |
| exams | id, title, subject, scheduled\_at, duration\_minutes, status, created\_by, attachment\_file\_id? | plus exam\_batches(exam\_id, batch\_id) |
| exam\_questions | id, exam\_id, position, text, options (JSON), correct\_index, attachment\_file\_id? | correct\_index never sent to students |
| exam\_attempts | id, exam\_id, student\_id, started\_at, deadline\_at, submitted\_at, score, total, violation\_count, status | UNIQUE(exam\_id, student\_id) |
| exam\_answers | attempt\_id, question\_id, selected\_index | PK on first two |
| results | id, exam\_id, student\_id, score, total, percentage, rank, percentile, label, published\_at | UNIQUE(exam\_id, student\_id) |
| facilities | id, name, type, schedule\_text, capacity, status |  |
| ground\_logs | id, student\_id, batch\_id, date, runs, shot\_put, other (JSON), notes, created\_by | UNIQUE(student\_id, date) |
| ground\_targets | id=1, run100m\_max\_s, run1600m\_max\_s, shot\_put\_min\_m | singleton |
| audit\_log | id, actor\_user\_id, action, entity, entity\_id, details (JSON), ip, at | append-only |

## 6. Auth and sessions

- Endpoints: POST /auth/login, POST /auth/logout, GET /auth/me, POST /auth/change-password, POST /users/:id/reset-password (admin).
- Login body `{ identifier, password }`. Identifier is the admin email, teacher email, or student PRN. The role comes from the user record, never from the client (the role tabs on the login screen are cosmetic).
- On success create a session and set cookie `__Host-vasid` (HttpOnly, Secure, SameSite=Lax, Path=/, Max-Age 7 days, no Domain). Store only the SHA-256 of the token in D1.
- Idle timeout 8h (sliding), absolute 7 days. Logout deletes the session. Password change or reset revokes all other sessions.
- Lockout: 5 failures lock the account for 15 minutes (users.failed\_attempts, locked\_until). Unknown user and wrong password return the same error, and a hash is always computed to equalize timing.
- Password minimum 8 characters (the frontend currently allows 6; raise it). Hash format `pbkdf2$100000$<salt>$<hash>`, versioned so it can be upgraded later. Pepper comes from the PEPPER secret.
- First admin: no seeded default password. `scripts/create-admin.ts` prints SQL containing the hash, to be run with `wrangler d1 execute` against the intended environment.
- Teacher and student accounts are created by the admin. The server generates a one-time temporary password, shown once to the admin, with must\_change\_password=true. Until it is changed, the API allows only change-password, me and logout.
- No email or SMS in v1. Password reset means an admin resets it.
- GET /auth/me returns `{ id, role, name, studentId?, trainerId?, mustChangePassword }`.

## 7. Permission matrix

C create, R read, U update, D delete or archive. Teacher scope: batches where batch.trainer\_id is their own trainer. Student scope: own record and own batch. Out-of-scope returns 404.

| Resource | Admin | Teacher | Student | Public |
| --- | --- | --- | --- | --- |
| Branding (name, subtitle, logo) | R | R | R | R |
| Academy profile (full) | RU | R | R | - |
| Notices | CRUD incl. drafts | R published | R published for all or own batch | - |
| Courses | CRUD | R | R | - |
| Trainers | CRUD | R own | R own batch's trainer (name, specialization) | - |
| Batches | CRUD | R assigned | R own | - |
| Students | CRUD | R in assigned batches | R self | - |
| Admissions | CRUD + approve | - | - | - |
| Timetable | CRUD | R assigned | R own batch | - |
| Attendance | CRUD all | CRU assigned batches, no future dates | R self | - |
| Fee plans | CRU | - | R self | - |
| Payments | C, R, void | - | R self | - |
| Receipts | R | - | R self | - |
| Fee QR | CRU | - | R | - |
| Notes | CRUD, publish | CRUD own, publish own | R published | - |
| Exams | CRUD | CRUD own | R eligible (own batch, scheduled), no answer keys | - |
| Exam attempts | R | R assigned batches | start, answer, submit self | - |
| Results | CRUD, publish | R assigned, publish for own exams | R self, published only | - |
| Ground facilities | CRUD | R | R | - |
| Ground logs | CRUD | CRU assigned batches | R self | - |
| Ground targets | RU | RU | R | - |
| Dashboard | all metrics | assigned scope | self | - |
| Users, password reset | CRUD | - | - | - |
| Audit log | R | - | - | - |
| Files | via owning resource | via owning resource | via owning resource | branding logo only |

**Test rule:** for every endpoint, automated tests for admin, teacher in scope, teacher out of scope, student self, another student, and unauthenticated, generated from this table.

## 8. Business rules

- **PRN:** allocated by the server at admission approval from counter `prn:<year>`. Default format `PRN-YYYY-NNNN` (confirm). Legacy PRNs are kept as they are and the counter is seeded above the highest one. Never client-supplied for new students.
- **Admission approval** (POST /admissions/:id/approve): one `db.batch` that creates the student (or links an existing one matched by PRN, else name + phone), creates the fee plan from the course fee, and marks the admission Approved with student\_id. Idempotent: approving twice returns the same student. Approved is terminal. Saving any non-approved status NEVER touches students (this fixes the legacy bug that deleted them).
- **Fees:** balance = max(0, plan total minus sum of Paid payments). Payment create is one batch: allocate receipt number from counter `receipt:<yyyymm>` (format `VA-YYYYMM-NNNN`), compute balance\_after on the server, insert. Client-sent pending amounts are ignored. Void sets status Void with a reason and an audit row, and voided amounts are excluded. Overpayment returns CONFLICT unless the admin sends `allowOverpay=true` (confirm). The student status 'Fee due' is derived from fees at read time, not stored.
- **Attendance:** UNIQUE(student\_id, date). Batch save is POST /attendance/batch-save with `{ date, batchId, records: [{ studentId, status }] }`, upserted in one batch. Teachers only for assigned batches. No future dates (IST). Edits to past dates are audited. Attendance % = Present / all rows (Late counts as not present; confirm).
- **Exams:** the student starts an attempt, the server sets started\_at and deadline\_at = started\_at + duration. Questions are returned without correct\_index. Answers are saved per question. Submit, or passing the deadline, triggers server-side grading (lazily on next access, plus a cron sweep). Score = number of correct answers. violation\_count (tab switches) is recorded as advisory only. One attempt per student per exam (retake rule is an open item). Students see an exam only when it is scheduled and for their batch.
- **Results and ranking:** a result row is created at grading and published by an admin or the exam's teacher. Rank is competition ranking (1, 2, 2, 4) by score within the exam. Percentile = percent of the exam cohort with a strictly lower score, 1 decimal. Label comes from academy\_profile.settings thresholds (default Excellent at 85% or more, Good at 60% or more, otherwise Needs improvement; confirm). Rank and percentile are recomputed with SQL window functions whenever results for that exam change.
- **Ground:** one log per student per date (upsert). Averages, best, worst, the baseline (configured target, else the batch's average for that date) and the labels Below standard, Below average, On track are computed by one shared pure function in the API and returned under `analysis`, replacing the client formulas.
- **Archive and delete guards:** archiving a batch is blocked while it has active students. A trainer cannot be archived while assigned to an active batch. A course cannot be archived while used by an active batch or student. Archived records disappear from pickers but their history stays readable. Payments are never deleted. A note delete removes the row, then the R2 object; if that fails the file is flagged orphaned for the sweeper.
- **Dashboard:** GET /dashboard computes role-scoped metrics from real tables. The demo KPIs and check-in times are either computed or removed.
- **Timetable:** an overlapping slot for the same trainer on the same day returns CONFLICT (optional, confirm).

## 9. Files (R2)

- One upload path: POST /files (multipart: file, purpose) creates a files row and an R2 object at `files/<yyyy>/<fileId>`. Keys are random and never contain user-supplied names.
- Limits and types by purpose: note\_attachment 25 MB (PDF, TXT, MD, DOC, DOCX). exam\_attachment 5 MB (same types). logo, fee\_qr and student\_photo 1 MB (PNG, JPEG, WEBP; logo may also be GIF).
- Validate extension, MIME and magic bytes. Store sha256. Reject empty files.
- Download is GET /files/:id/content. Authorize through the owning resource, stream from R2, send `Content-Disposition: attachment` (inline only for logo and QR images), `X-Content-Type-Options: nosniff`, `Cache-Control: private`.
- The legacy 1 GiB note limit is dropped. Worker request bodies are capped (about 100 MB on Free and Pro), so 25 MB keeps headroom. Videos or larger files would need presigned multipart uploads, which is out of scope.
- No malware scanning in v1. Accepted risk, mitigated by download-as-attachment only. Revisit later.
- Receipts: B5 returns receipt data as JSON and PDF generation stays client-side.
- A cron sweep deletes files rows still pending after 1 hour or left unreferenced, together with their R2 objects.

## 10. Phases

Each phase ends with: typecheck, tests, deploy to staging, manual checklist, docs updated. Flip `USE_MOCK` per feature only after that feature's endpoints pass on staging.

**B0. Foundation and isolation**

- Delivers: apps/api scaffold (Hono, Zod, Drizzle). wrangler config for staging and production with NEW D1 and R2 names. Static assets with SPA fallback (delete `_redirects` and `vercel.json`). GET /api/v1/health. Security headers, Origin check, error envelope, request id. Migration tooling. Vitest with the Workers pool. CI (typecheck, test, deploy staging). docs/DEPLOY.md with the resource-creation commands and the isolation checklist.
- Acceptance: health works on the staging hostname. A deep-link refresh serves index.html. A test proves no cookie has a Domain attribute. A config check shows only `veer-academy-*` resource names.

**B1. Auth, users, profile**

- Delivers: users, sessions, audit\_log, academy\_profile. login, logout, me, change-password, reset-password. create-admin script. Lockout. must\_change\_password gate. Public branding endpoint (name and subtitle; logo wired in B6). requireRole and scope helpers. The permission-matrix test harness.
- Acceptance: login, lockout and session-expiry tests. Cookie flag test. Origin check test. Admin can edit the profile.
- Frontend: apiClient moves to same-origin cookies and drops token storage. Single identifier login field. Handle 401 (session expired) and 403. Force-change-password screen. Remove plaintext password storage.

**B2. Master data**

- Tables: courses, trainers, batches, students, notices, facilities, timetable\_entries. Creating a trainer or student also creates its user with a temporary password.
- Delivers: CRUD, archive guards, scoped reads, pagination, search and sort.
- Acceptance: matrix tests, archive guards, unique constraints.
- Frontend: DTOs and mappers switch to ids (courseId, batchId, trainerId). Remove name-based joins.

**B3. Admissions and PRN**

- Delivers: admissions CRUD, approve endpoint (section 8), counters.
- Acceptance: approval is atomic and idempotent. No duplicate PRN under concurrent approvals. Non-approved saves never delete students.
- Frontend: replace the client approval workflow with one call.

**B4. Attendance**

- Delivers: attendance, batch-save, scoped reads, derived percentage.
- Acceptance: UNIQUE(student\_id, date) holds. A teacher is blocked outside their batches. No future dates.
- Frontend: Late control (or remove Late from the enum), batch-save call.

**B5. Fees and receipts**

- Delivers: fee\_plans, payments, void, receipt data endpoint, QR setting (file wired in B6).
- Acceptance: receipt numbers unique under concurrency. Balances match section 8. Idempotency-Key works. Students see only their own.
- Frontend: money as numbers (paise), remove the client receipt numbering, keep client PDF generation fed by the receipt endpoint.

**B6. Files and notes**

- Delivers: files module, notes, note publication, logo, fee QR and student photo uploads, orphan sweeper cron.
- Acceptance: type, size and magic-byte validation. Unauthorized download returns 404. The bucket has no public access.
- Frontend: replace IndexedDB and data-URL storage with API uploads and downloads.

**B7. Exams and results**

- Delivers: exams, questions, attempts, answers, results, ranking, deadline finalization cron.
- Acceptance: answer keys never reach students. The deadline is enforced by the server. Rank and percentile match section 8, including ties.
- Frontend: the exam runner starts and submits attempts via the API. Results carry examId.

**B8. Ground management and dashboard**

- Delivers: facilities (if not done), ground\_logs, ground\_targets, the shared analysis function, GET /dashboard.
- Acceptance: one log per student per date. The dashboard is role-scoped.
- Frontend: remove the client formulas and the demo dashboard data.

**B9. Migration and go-live**

- Delivers: an admin-only Legacy export page in the frontend. This is needed because the data lives only in the browser (localStorage and IndexedDB) that has been used. Plus scripts/import-legacy.ts: dry-run by default, maps names to ids, reports duplicate PRNs and orphan references, drops plaintext passwords, uploads note files to this project's bucket only. Plus rate-limit review, backups, production cutover runbook.
- Acceptance: a dry run on real exported data with an orphan and duplicate report reviewed by the owner. Staging rehearsal. Production cutover with a rollback plan.

## 11. Cross-phase frontend changes

- apiClient: same-origin cookies, no Bearer token, no localStorage session.
- Login: one identifier field. Teachers use their email, students their PRN.
- Remove all password fields from client data and the seed.
- DTOs and mappers: ids instead of names. Money in paise. Real dates.
- Delete `_redirects` and `vercel.json` (the Worker handles the SPA fallback).
- Keep per-service `USE_MOCK` until each feature is live, then remove the mock layer.
- Handle error codes (401, 403, 404, 409, 429) in one place.

## 12. Environments, testing, deploy

- **Environments:** local (`wrangler dev` with local D1 and R2 simulation), staging (own D1 and R2, optionally behind Cloudflare Access), production.
- **Migrations:** numbered SQL, applied to staging first, then production. Expand then contract, so a deploy never needs a breaking change in one step. Export the production D1 before every migration. D1 Time Travel is the backup safety net.
- **Tests:** Vitest with the Workers pool. Permission-matrix tests (section 7). Business-rule tests (section 8). Isolation tests (section 2). Optional Playwright smoke tests on staging.
- **Per-phase done:** typecheck, tests pass, staging deploy, manual checklist, this plan updated.

## 13. Open items (owner decisions)

1. Final subdomain names and the domain.
2. Cloudflare plan (Workers Paid recommended).
3. PRN format for new students.
4. Result label thresholds (default 85% and 60%).
5. Whether Late counts as attended.
6. Retake rule for exams, and whether a teacher manages only their own notes and exams or all.
7. Overpayment policy.
8. Teacher email addresses (required for login).
9. Timetable overlap check on or off.
10. Malware scanning later, or accept the risk.
11. Whether staging sits behind Cloudflare Access.

## 14. Template for a phase prompt

When asked for 'the prompt for Phase Bn', Claude writes a Copilot prompt with these parts: (1) context and the isolation rules from section 2; (2) the exact scope from section 10; (3) the relevant tables from section 5, rules from section 8 and matrix rows from section 7; (4) conventions from section 4; (5) numbered tasks in order, with 'run typecheck and tests after each step'; (6) acceptance tests to write; (7) frontend changes; (8) a stop-and-report format (what changed, tests run, anything untested, anything that needs an owner decision). Rules for every prompt: no behavior outside the phase scope, and never touch resources outside `veer-academy-*`.

## 15. Decision log

| Change | From | To | Reason |
| --- | --- | --- | --- |
| Hosting | Node server and Postgres elsewhere | Cloudflare Worker, D1, R2 | Owner already uses Cloudflare and wants isolation on a subdomain |
| ORM and framework | Prisma, Fastify or Express | Drizzle, Hono | Runs on Workers with D1 |
| Sessions | JWT plus refresh token | Server-side sessions in a host-only cookie | Revocable, no token in JS, simpler on one origin |
| Password hash | Argon2 | PBKDF2-SHA256 100k | Native in Workers; Argon2 is not |
| Transactions | Postgres transactions | D1 batch and atomic counters | D1 has no interactive transactions |
| Note file limit | 1 GiB | 25 MB | Worker request body cap |
| Note and attachment storage | IndexedDB and data URLs | R2 with authorized download | Shared, durable, access-controlled |

## 16. Owner decisions and Free-plan adjustments (supersede sections 1, 8, 13 where they conflict)

| Item | Decision |
| --- | --- |
| Domain and hostnames | Domain `primesolutions.app`. Prod `shauryaacademy.primesolutions.app` (the owner typed 'shauryaacdemy'; CONFIRM the spelling before binding the domain). Staging `shauryaacademy-stg.primesolutions.app`, with its own D1 and R2. |
| Cloudflare plan | Workers Free for now. Upgrade to Paid when there are real paying users, or earlier if the password-hashing CPU test below fails. |
| PRN | `SCA` + at least 4 digits (SCA0001). Counter key `prn`, no year. Legacy PRNs are kept as they are, and the counter is seeded above the highest existing SCA number. Unique constraint. |
| Result labels | Defaults: Excellent at 85% or more, Good at 60% or more, otherwise Needs improvement. |
| Late | Late counts as attended. Attendance % = (Present + Late) / all rows. |
| Exam retake | One attempt per student per exam. An admin can reset an attempt (audited) to allow a retake. |
| Ownership | Teachers manage their own exams, notes and the results of their own exams. Admin manages all. |
| Overpayment | Never blocked, no charges or penalties. The payment row stores `overpaid_paise` (amount beyond the outstanding balance) and the UI shows a non-blocking reminder. No credit ledger. Replaces the allowOverpay rule in section 8. |
| Onboarding | The provider creates and hands over credentials. First admin via create-admin script. `login_id` is a free-form unique username (an email is allowed), so teachers do not need an email. Students log in with their PRN. By default the academy admin creates teacher and student accounts in-app (temporary password shown once); confirm if the provider wants to create all accounts instead. |
| Timetable overlap | Enabled. The same trainer or the same batch overlapping on a day returns CONFLICT. An admin can pass `force=true`. |
| Malware scanning | None in v1. Attachment-only downloads, type and size limits. Revisit on the Paid plan. |
| Staging | Yes. A separate copy of the app with its own D1 and R2, used to test every change before production. Optionally behind Cloudflare Access. |

**Free-plan adjustments (limits checked December 2026):**

- **CPU:** 10 ms per request on Free. PBKDF2 with 100k iterations will probably exceed it (error 1102). B1 starts with a measurement spike on staging. If it fails, move to Workers Paid ($5/month) before real student data goes live. Do not lower the iteration count to fit Free.
- **Quotas are per Cloudflare account, shared with the owner's other projects:** 100,000 Worker requests/day, and for D1 5 million rows read/day, 100,000 rows written/day, 5 GB total. Another project's traffic can use up this app's quota and the reverse. Monitor usage. Paid removes the request cap.
- **Queries per request:** 50 on Free. Budget at most 30 per request. Bulk writes use ONE statement with `json_each(?)`, for example `INSERT ... SELECT ... FROM json_each(?) ON CONFLICT DO UPDATE`. This also avoids the 100 bound-parameter limit. The dashboard uses a few aggregate queries, not one query per card.
- **Sessions:** update `last_seen_at` only when it is older than 10 minutes, so a request does not cost a write.
- **Cron:** also 10 ms CPU. Each sweep processes at most 200 rows per run.
- **Backups:** D1 Time Travel is 7 days on Free (30 on Paid). Export the production database before every migration.
- **Reads:** index every filter and join column, and always paginate.

**Still to confirm:** hostname spelling, whether the provider or the academy admin creates teacher and student accounts, and the result of the B1 hashing CPU test.
