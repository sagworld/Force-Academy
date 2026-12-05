# Open Questions

## B1c transition behavior

- Only the admin can log in until B2 creates teacher and student accounts. Teacher and student screens still read mock data and cannot be reached with real accounts yet.
- The login page obtains only the academy name and subtitle from the public branding endpoint. The signed-in academy profile page allows admins to edit name, subtitle, address, phone, and email; logo and QR editing are not implemented.
- Auth/session behavior is implemented with a same-origin `__Host-vasid` cookie. Remaining security and operational decisions are listed in [DEPLOY.md](./DEPLOY.md) and [AUTH_AND_FILES.md](./AUTH_AND_FILES.md).

## Data relationships and deletion

Current mock-backed delete actions remove only the selected collection record. The frontend does not cascade or null related values:

- **Student:** removes the `students` entry only. `attendance` and `groundLogs` may retain `studentId`; `payments` and `results` may retain the student's name; and `studentFees` may retain a value keyed by the removed student ID.
- **Batch:** removes the `batches` entry only. Student, timetable, attendance, ground-log, and result records may retain the batch name as plain text.
- **Trainer:** removes the `trainers` entry only. Batch and timetable records may retain the trainer name as plain text.
- **Notice:** removes the `notices` entry only. There are no current notice references to clean up.
- **Examination:** removes the `examinations` entry only. Current result records do not contain an examination ID, so no result is removed.
- **Note:** the note record is removed and its attachment is deleted from IndexedDB first. If attachment deletion fails, the note record is retained.

**Backend decision:** Decide whether to retain this non-cascading behavior, enforce referential integrity, or introduce archival/soft-delete flows. The current model stores several relationships as names rather than stable foreign keys.

## Domain model and remaining validations

- Courses are labels embedded in student and batch records, not a standalone entity. There is no course service or dedicated course route in the current app.
- Batch, trainer, student, and examination relationships are often represented by display names or strings instead of IDs. Decide how later backend migrations should normalize these relationships.
- Fee totals, attendance percentages, test results, and example dashboard metrics include hardcoded or locally computed values. Confirm which values are authoritative and which calculations belong on the backend.
- The admission workflow currently deletes matching student records when an application is saved with a status other than Approved. Confirm whether this is intended; it is potentially destructive.
- PRN generation and uniqueness, attendance uniqueness per student/date, fee currency/rounding/refunds, receipt sequencing, exam timing/attempt rules, and ranking/percentile calculations need authoritative server rules.
- Exam duration is descriptive today; the client has no timer or persisted attempt. Browser tab-switch/copy restrictions can be bypassed and are not security controls.
- File limits are inconsistent: notes allow up to 1 GiB, examination attachments up to 1 MiB, and the exam preview path has no common size cap. Define server-side MIME/size limits, malware scanning, storage, and retention.
- The fee parser removes currency characters client-side; define canonical decimal precision, negative/invalid amount handling, and partial/overpayment/refund behavior.
- Dashboard KPIs, check-in times, and several banner counts are demo values. Decide which should be computed from authoritative records.
- Local mock feature data and IndexedDB note files are not migrated to the backend in B1c. Plan data migration, duplicate-PRN resolution, and orphan-reference handling before those features move.
