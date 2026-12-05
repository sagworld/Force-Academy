# Open Questions

## Data relationships and deletion

Current delete actions remove only the selected collection record. The frontend does not cascade or null related values:

- **Student:** removes the `students` entry only. `attendance` and `groundLogs` may retain `studentId`; `payments` and `results` may retain the student's name; and `studentFees` may retain a value keyed by the removed student ID.
- **Batch:** removes the `batches` entry only. Student, timetable, attendance, ground-log, and result records may retain the batch name as plain text.
- **Trainer:** removes the `trainers` entry only. Batch and timetable records may retain the trainer name as plain text.
- **Notice:** removes the `notices` entry only. There are no current notice references to clean up.
- **Examination:** removes the `examinations` entry only. Current result records do not contain an examination ID, so no result is removed.
- **Note:** the note record is removed and its attachment is deleted from IndexedDB first. If attachment deletion fails, the note record is retained.

**Backend decision:** Decide whether to retain this non-cascading behavior, enforce referential integrity, or introduce archival/soft-delete flows. The current model stores several relationships as names rather than stable foreign keys.

## Authentication and security

- **ASSUMPTION:** `Admin@123` is a development-only mock password. It is the seeded/fallback administrator password in the frontend.
- Teacher accounts without a saved password authenticate using their name; student accounts without a saved password authenticate using their PRN.
- Passwords changed in this frontend are stored as plaintext in browser `localStorage` data. The current administrator password is also stored there after it is changed.
- The signed-in user and role are persisted in browser `localStorage`. Route guards and role filtering are client-side UX controls, not authorization boundaries.
- Student, trainer, fee, attendance, exam, and result data are stored client-side. No server session, token validation, password hashing, or backend authorization is present.
- **Backend decision:** Define authentication/session handling, password hashing and reset flows, server-side authorization, storage and retention rules for personal and payment-related data, and audit requirements before connecting a production API.

## Domain model

- **ASSUMPTION:** Courses are labels embedded in student and batch records, not a standalone entity. There is no course service or dedicated course route in the current app.
- Batch, trainer, student, and examination relationships are often represented by display names or strings instead of IDs. Decide whether the backend will normalize these relationships and how migrations should preserve existing records.
- Fee totals, attendance percentages, test results, and example dashboard metrics include hardcoded or locally computed values. Confirm which values are authoritative and which calculations belong on the backend.

## Additional validations and backend decisions

- The admission workflow currently deletes matching student records when an application is saved with a status other than Approved. Confirm whether this is intended; it is potentially destructive.
- Confirm stable foreign keys, course modeling, and allowed status transitions. Current student/batch/trainer/exam relationships frequently use names or display strings.
- PRN generation and uniqueness, attendance uniqueness per student/date, fee currency/rounding/refunds, receipt sequencing, exam timing/attempt rules, and ranking/percentile calculations need authoritative server rules.
- Exam duration is descriptive today; the client has no timer or persisted attempt. Browser tab-switch/copy restrictions can be bypassed and are not security controls.
- File limits are inconsistent: notes allow up to 1 GiB, examination attachments up to 1 MiB, and the exam preview path has no common size cap. Define server-side MIME/size limits, malware scanning, storage, and retention.
- The fee parser removes currency characters client-side; define canonical decimal precision, negative/invalid amount handling, and partial/overpayment/refund behavior.
- Dashboard KPIs, check-in times, and several banner counts are demo values. Decide which should be computed from authoritative records.
- Agree API query conventions, update verb, list envelope, error codes, receipt response format, public profile fields, token lifecycle, and CORS/CSRF policy.
- Data migration must include localStorage `veer-academy-data`, `veer-academy-user`, locale preferences, and IndexedDB `veer-academy-notes` files. Resolve duplicate PRNs and orphan references, and remove plaintext passwords.
- **ASSUMPTION:** `public` is a read-only role used only to fetch academy branding on the login screen; confirm which profile fields may be public.
- Netlify-style `_redirects` and Vercel rewrite files exist, but deployed SPA fallback behavior remains unverified.
