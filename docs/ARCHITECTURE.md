# Architecture

## Structure

```text
apps/web/src/
  app/                 App.jsx, router.jsx, AuthContext, UIContext, route guards
  features/<feature>/
    components/        Feature UI
    hooks/             Data loading and feature actions
    mappers/           Stored/API <-> UI DTO mapping
    pages/             Route entry components
    services/          Async feature data access and mock/API switch
  services/            apiClient.js, fileService.js
  shared/
    components/        Reusable UI and layouts
    constants/         Navigation, roles, column definitions
    hooks/             useCollection and shared navigation
    services/          UI preference persistence
    storage/           Reactive localStorage store and retained legacy IndexedDB note files
    utils/             Shared domain helpers
```

`@/` aliases to `apps/web/src/` in the Vite app's `jsconfig.json`. Tailwind and existing CSS remain in use. No CSS `@apply` was introduced.

## Routes: route -> page -> feature

| Route | Page / feature | Allowed roles |
|---|---|---|
| `/login` | `auth/pages/LoginPage` | Public |
| `/paper-setting` | `examinations/pages/PrimePaperSettingPage` | prime |
| `/dashboard` | `dashboard/pages/DashboardPage` | admin, teacher, student |
| `/notices` | `notices/pages/NoticeBoardPage` | admin, teacher, student |
| `/academy-profile` | `academy-profile/pages/AcademyProfilePage` | admin |
| `/courses-batches` | `courses/pages/CoursesPage` | admin, student |
| `/courses`, `/batches` | Redirect to `/courses-batches` | admin, student |
| `/students` | `students/pages/StudentsPage` | admin, teacher, student |
| `/students/:id` | `students/pages/StudentDetailPage` | admin |
| `/admissions` | `admissions/pages/AdmissionsPage` | admin |
| `/attendance` | `attendance/pages/AttendancePage` | admin, teacher, student |
| `/ground-management` | `ground-management/pages/GroundManagementPage` (daily training and facilities) | admin, teacher, student |
| `/fees` | `fees/pages/FeesPage` | admin, student |
| `/timetable` | `timetable/pages/TimetablePage` | admin, teacher, student |
| `/teachers` | `trainers/pages/TrainersPage` | admin |
| `/notes` | `notes/pages/NotesPage` | admin, teacher, student |
| `/examinations` | `examinations/pages/ExaminationsPage` | admin, teacher, student |
| `/results` | `results/pages/ResultsPage` | admin, teacher, student |
| `*` | shared `NotFoundPage` within AppLayout | authenticated |

The central router is `apps/web/src/app/router.jsx`. Route pages are lazy-loaded. Auth routes use `AuthLayout`; protected routes use `AppLayout` with sidebar/header and `<Outlet />`. `ProtectedRoute` waits for session hydration and redirects unauthenticated users to `/login`; `RoleRoute` redirects disallowed roles to `/dashboard`. Sidebar filtering uses the same role-page constants.

## Data flow and state

Feature page → feature hook → async feature service → mapper → shared reactive mock storage (or API client when that feature's `USE_MOCK` is false). Courses, trainers, batches, students, notices, facilities, and timetable now use the same-origin API. Their lists send server-side search, filters, sorting, and pagination; related entities are submitted by ID and joined display names come from API DTOs. Authorization and record scoping stay in the API policy layer rather than being repeated in these feature services. Students and trainers receive one-time credentials in a transient share modal; the client does not persist them.

Admissions now use the admin-only API, including server-side search, filtering, sorting, and pagination. Application edits only change the application. The explicit approval endpoint atomically creates the student and login, links the application, and creates a fee plan when a positive fee was entered. Duplicate detection is advisory; an admin can explicitly force approval to create a separate student. Attendance uses the API for roster marking, scoped history, and summaries; batch saves upsert records without replacing the retained localStorage attendance data. Fee plans, payments, summaries, overviews, receipt data, and payment lifecycle operations use the fees API. The fee mapper is the only boundary converting API paise values to/from rupees; receipt PDFs are generated in the browser from the API receipt response. Legacy payment and student-fee values remain in localStorage for B9 but are no longer read by fee services. Notes, file uploads, and downloads use the API; the private `FILES` R2 bucket is only accessed through authenticated API routes except for the active public academy logo endpoint. Academy logos, fee QR images, and student photos attach through validated file IDs. The legacy `veer-academy-notes` IndexedDB database and old localStorage note data are retained for B9 but are no longer read or written by the notes feature. Exams, attempts, and results use the API; exam scoring, attempt deadlines, rank, percentile, and publication state are server-owned. Legacy localStorage examination/result records remain intact for B9 but are no longer read by migrated feature services. Ground logs and targets use the ground API; shared analysis is server-computed, and students have read-only access to their own logs. The dashboard reads one role-scoped API endpoint rather than composing data across feature services. Retained legacy localStorage and IndexedDB data remains available for B9 export; migrated features do not read it.

Prime paper setting is a separate portal mode with its own D1 database and Prime-only login scope. The Prime Worker sends exam papers over per-academy bearer-token connectors; each academy receives the paper in its own D1 as a Draft approval request. Only an academy admin or a teacher assigned to all selected batches can approve it, and approval is what changes it to Scheduled for student visibility. Connector tokens are encrypted in the Prime database and never copied into browser storage or audit details.

`apps/web/src/shared/storage/localStore.js` keeps a snapshot and synchronous `subscribe`/`getDataSnapshot` primitives required by `useSyncExternalStore`; mutations notify subscribers, including cross-tab `storage` events. Feature hooks consume service-provided subscription methods rather than importing storage. Auth and locale preference persistence also go through services. Existing legacy admissions and attendance data remains untouched in localStorage for the B9 export and is no longer read by those feature services.

Auth and UI contexts hold the signed-in user, auth hydration, password-dialog state, locale, global search, sidebar/mobile-search state, and toast state. Auth state is loaded from `/api/v1/auth/me` and is not persisted in localStorage; the API session uses the host-only `__Host-vasid` cookie. Locale preference uses localStorage. A forced password change gates protected routes. The academy profile is loaded/saved through the API. The legacy IndexedDB notes database and legacy feature records remain retained for B9 but are not accessed by migrated feature services. There is no state-management library.

Cross-feature code imports public `index.js` exports. The dashboard service reads its role-scoped dashboard endpoint directly; student detail loads attendance, fee, and ground data from their respective services. `records` is a shared CRUD UI feature used by multiple route features.

## Shared components

- Layout: `AppLayout`, `AuthLayout`, `Sidebar`, `Header`, `NotFoundPage`
- UI: `Avatar`, `LanguageSelect`, `MetricCard`, `StatusPill`
- Records: `DataPage`, `FeatureCrudPage`, `RecordModal`
- Common hooks/utilities: `useCollection`, `usePageNavigation`, date/fee/identity helpers

## Adding a feature

1. Add `apps/web/src/features/<name>/` with a mapper, async service, hook, components, and page.
2. Keep storage/API access inside the service; expose service/hook/component contracts from `index.js`.
3. Accept the current user on list/get-by-ID reads and scope mock results; enforce authorization in the API policy layer.
4. Add a lazy route and role guard in `apps/web/src/app/router.jsx`; add role navigation and `pagePaths`/column metadata where relevant.
5. Add focused docs for fields, endpoints, permissions, validations, and deletion behavior. Run `npm run build`.

## Deployment

The React app is in `apps/web`; the Worker API and static asset configuration are in `apps/api`. Build the web workspace before local Worker development or deployment with `npm run build:web`. One Worker per environment serves the static build and the same-origin API below `/api/v1`. The asset binding uses the SPA fallback for non-API paths, while `/api/*` is routed to the Worker first. `apps/web/public/_headers` supplies the required static security headers.

The production custom domain is `shauryaacademy.primesolutions.app`; confirm it before deploying. A staging environment remains in the Wrangler config for isolation completeness but is unused and must not be deployed. The Worker config contains only the D1 `DB`, private R2 `FILES`, and static `ASSETS` bindings. Migration `0003_master_data.sql` adds the seven master-data tables and their indexes; `0004_admissions.sql` adds admissions and fee plans; `0005_attendance.sql` adds attendance and its indexes; `0006_fees_payments.sql` adds payments and their indexes; `0007_files_notes.sql` adds file metadata and notes; `0008_exams_results.sql` adds exams, attempts, answers, and results; `0009_ground_management.sql` adds ground logs and singleton targets. The bucket must not have public access, an `r2.dev` URL, or a public custom domain. See [API.md](./API.md) for implemented endpoints and [DEPLOY.md](./DEPLOY.md) for user-run provisioning and deployment commands.

API requests are same-origin only; no CORS is configured. The Vite development server proxies `/api` to the local Worker on port 8787. Use `npm run dev:all` for the web app and Worker, and `npm run db:migrate:local` to prepare local D1. Admins can create teacher and student logins through the master-data API. See [API.md](./API.md) for implemented endpoints and [DEPLOY.md](./DEPLOY.md) for local setup and user-run production commands.

Login, password-change, and file-upload throttles use the `rate_limits` D1 table; checks are atomic upserts and do not add a Worker binding. The daily cron removes at most 200 expired throttle rows. API request logs are JSON and contain only request ID, method, pathname, status, duration, and user ID; 500s also log the error name and message. JSON bodies are capped at 1 MiB, while multipart files retain their dedicated limits. The Worker requires the `PEPPER` secret for password-hashing routes; it is not a Wrangler `vars` value or a repository default.

The static and API CSP allow the PDF.js worker (`worker-src 'self' blob:`) and currently permit Google Fonts via `fonts.googleapis.com` and `fonts.gstatic.com` in addition to self. This is a compatibility exception to the original self-only font policy; tightening it will require checking the current font imports and may affect typography. Do not broaden CSP without reporting the compatibility issue.
