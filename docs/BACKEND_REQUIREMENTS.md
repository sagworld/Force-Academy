# Backend requirements

The current frontend is a mock client, not a substitute for server-side integrity or authorization.

## Must move server-side

- **Authentication and authorization:** hashed credentials, verified sessions/tokens, role/scope checks, rate limits, password reset/change, audit trails, and access revocation.
- **PRN:** generation, normalization, uniqueness, concurrency safety, and policy for collisions/migrations. Current generation uses client-visible student/admission data.
- **Admissions:** approval should atomically create/update a student, allocate PRN, set initial fee when applicable, and close/archive the application. Clarify why a non-approved save currently deletes matching student records.
- **Fees:** authoritative totals, currency/decimal handling, payment status transitions, balance calculation, refunds/adjustments, duplicate payment prevention, and atomic receipt numbering. Never trust a client-supplied pending amount.
- **Attendance:** unique constraint per student/date (or student/session), authorized-batch validation, idempotent batch save, and audit history for edits.
- **Exams:** server-owned exam schedule/duration, attempts, timing, answer evaluation, scoring, tab-switch policy, submission deadlines, question secrecy, and retake rules. Browser visibility/copy restrictions are bypassable and not security controls.
- **Results/ranking:** authoritative calculation, tie handling, cohort selection, percentile definition, snapshots/versioning, and publication permissions. Current percentile/status fields are stored display data.
- **Files:** server/object storage, content validation, size limits, malware scanning, authenticated download, retention/deletion, and migration from localStorage data URLs/IndexedDB blobs.
- **Relationships and deletes:** stable foreign keys, explicit restrict/cascade/archive policy, and transaction-safe handling of historical records. Current deletes are non-cascading and some references are display names.
- **Search/pagination:** apply filters, sorting, paging, total counts, and permissions on the server. Agree the `filters` encoding and standardized list response.

## Migration notes

Current mock application data is one JSON object under localStorage key `veer-academy-data`, merged over the initial seed by `shared/storage/localStore.js`. It contains collections such as `students`, `admissions`, `batches`, `attendance`, `grounds`, `groundLogs`, `payments`, `trainers`, `notes`, `examinations`, `results`, `timetable`, `notices`, and `profile`, plus `studentFees`, `feeQrCode`, and `groundTargets`. Auth and academy-profile data now use the API.

Locale preference remains in localStorage. Legacy `veer-academy-user` and token keys are removed on app startup, and the mock store strips old plaintext password fields. Note binary data is in IndexedDB database `veer-academy-notes`, object store `files`, keyed by attachment ID. Future migration must reconcile approved admission records, normalize PRNs, identify duplicates, map display names to stable IDs, import files, validate payload sizes, and preserve or intentionally discard orphan records. There is no migration/export utility in the current frontend.
