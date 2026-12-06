# Open Questions

## B2b transition behavior

- Admin, teacher, and student accounts can now authenticate. The seven master-data features—courses, trainers, batches, students, notices, facilities, and timetable—read and write through the API. Server policies determine which records each role can see.
- B3 admissions now use the API and are admin-only. Application saves do not create or mutate students; approval creates a separate student and login, links the application, and displays one-time credentials. Possible duplicates require explicit admin force approval. See `docs/API.md` for the supported transitions and idempotency behavior.
- B4 attendance now uses API-backed batch marking, scoped student history, and authoritative attendance summaries. The legacy localStorage attendance data is retained for the B9 export but is no longer read. Teacher edits are limited to the last seven days; student-facing attendance percentages count Late as attended.
- B5 fee plans, payments, receipts, and summaries now use the API. Paid amounts alone affect balances; Pending/Overdue are dues, and Void records are excluded. API amounts are integer paise; the fee mapper handles the rupee conversion. Legacy payment and student-fee values remain stored for B9 but are no longer read. B6 adds admin fee-QR upload and student display; payment processing remains unchanged.
- Existing migrated collection data in `veer-academy-data` is intentionally left untouched for the B9 legacy export. New mock-feature changes are written to `veer-academy-data-v2`.
- B6 adds academy logo and fee-QR uploads, student photos, and server-backed note files. The R2 `FILES` bucket must remain private; the public branding route serves only the active academy logo.
- B7 migrates exams, attempts, and results to the API. Legacy examination and result records remain stored for B9, but migrated feature services no longer read them.

## B8 completion

Ground logs and targets now use the API and stable student/batch IDs. Dashboard views use role-scoped aggregates from real tables; unsupported demo KPIs and check-in times were removed. The legacy localStorage ground data remains untouched for B9 export and is no longer read by the feature.

## Data relationships and deletion

- Courses, trainers, batches, and students use API IDs and archive/restore. Archiving a student or trainer disables the linked login and removes its sessions. The API blocks archiving courses, trainers, or batches while active dependencies remain.
- Notices, facilities, and timetable entries are hard-deleted through the API.
- Ground logs retain the batch at the time of saving and are protected by student/batch foreign keys; attendance is API-backed and retains history when students move or are archived. Exam/result history uses stable API IDs and is retained when an exam is archived.
- Notes are API-backed. Deleting a note deletes its R2 object; failed object deletion leaves a `deleting` file row for the scheduled sweeper. The old `veer-academy-notes` IndexedDB database and legacy note data remain untouched for B9.
- Exam question previews from uploaded notes remain client-side reference assistance; saved questions, attempt answers, and grading use the API. Exam attachments use the private file API and are downloadable by students only after they start an attempt.

## Domain model and remaining validations

- Admissions now store optional API course and batch IDs. Approval requires an active course; a selected batch must belong to that course. Fee plans are created during approval only when the application contains a positive fee.
- Attendance uniqueness per student/date, historical batch snapshots, Late-as-attended percentages, and teacher edit windows are enforced by the B4 API. Fee plan balances, paise precision, overpayment, monthly receipt sequencing, idempotency, and void behavior are enforced by the B5 API. Exam scheduling windows, persisted attempts, server-time deadlines, grading, publication, competition ranks, and percentiles are enforced by the B7 API.
- Browser tab-switch/copy restrictions remain advisory client UX signals and are not security controls; violation counts do not affect grading.
- B6 note uploads are limited to 25 MiB and validated by extension, declared MIME, and file signature. B7 exam attachments use the same private file API with a 5 MiB limit; note-file question suggestions remain client-side.
- Admin ground-log deletion is permanent and audited; target changes are audited without personal data.
- Local mock feature data, old note metadata, and the IndexedDB note-file database are retained for the B9 legacy export. They are no longer read or written by the migrated notes feature; plan export and orphan-reference handling before cleanup.
