# Open Questions

## B2b transition behavior

- Admin, teacher, and student accounts can now authenticate. The seven master-data features—courses, trainers, batches, students, notices, facilities, and timetable—read and write through the API. Server policies determine which records each role can see.
- B3 admissions now use the API and are admin-only. Application saves do not create or mutate students; approval creates a separate student and login, links the application, and displays one-time credentials. Possible duplicates require explicit admin force approval. See `docs/API.md` for the supported transitions and idempotency behavior.
- B4 attendance now uses API-backed batch marking, scoped student history, and authoritative attendance summaries. The legacy localStorage attendance data is retained for the B9 export but is no longer read. Teacher edits are limited to the last seven days; student-facing attendance percentages count Late as attended.
- B5 fee plans, payments, receipts, and summaries now use the API. Paid amounts alone affect balances; Pending/Overdue are dues, and Void records are excluded. API amounts are integer paise; the fee mapper handles the rupee conversion. Legacy payment and student-fee values remain stored for B9 but are no longer read. Fee QR upload/payment is deferred to B6.
- Existing migrated collection data in `veer-academy-data` is intentionally left untouched for the B9 legacy export. New mock-feature changes are written to `veer-academy-data-v2`.
- The signed-in academy profile still supports name, subtitle, address, phone, and email only. Logo and QR editing are not implemented.

## Mock-feature limitations until B6–B8

These screens still use mock records and have not migrated their student or batch references to stable API IDs. When a reference no longer matches an API record, the UI shows a deleted-record fallback where available. The mock records are not synchronized with the master-data API:

- **Ground Management — Daily training:** historical logs remain local and may show “Deleted student” / “Deleted batch”. The Facilities section is API-backed.
- **Results & Rankings:** results remain local and can show deleted student/batch fallbacks.
- **Examinations:** exam records and attempts remain local; batch choices are sourced from the API, but the exam itself is not migrated.
- **Notes:** note metadata and attachments remain local/IndexedDB-backed.
- **Dashboard and student overview:** attendance and student fee status use their summary APIs. Other cards and historical details still combine mock data with API master data and are not authoritative reports; keep those dashboard cards mock-backed until B8.

## Data relationships and deletion

- Courses, trainers, batches, and students use API IDs and archive/restore. Archiving a student or trainer disables the linked login and removes its sessions. The API blocks archiving courses, trainers, or batches while active dependencies remain.
- Notices, facilities, and timetable entries are hard-deleted through the API.
- Remaining mock-backed delete actions do not cascade: ground logs and results may retain old student IDs or names. Attendance is API-backed and retains history when students move or are archived.
- Mock examinations do not have a persisted attempt relationship to migrate. Mock notes delete their IndexedDB attachment before removing the note record; if attachment deletion fails, the note is retained.

## Domain model and remaining validations

- Admissions now store optional API course and batch IDs. Approval requires an active course; a selected batch must belong to that course. Fee plans are created during approval only when the application contains a positive fee.
- Attendance uniqueness per student/date, historical batch snapshots, Late-as-attended percentages, and teacher edit windows are enforced by the B4 API. Fee plan balances, paise precision, overpayment, monthly receipt sequencing, idempotency, and void behavior are enforced by the B5 API. Fee QR remains out of scope until B6. Exam timing/attempt rules and ranking/percentile calculations remain for B6–B8.
- Exam duration is descriptive today; the client has no timer or persisted attempt. Browser tab-switch/copy restrictions can be bypassed and are not security controls.
- File limits are inconsistent: notes allow up to 1 GiB, examination attachments up to 1 MiB, and the exam preview path has no common size cap. Define server-side MIME/size limits, malware scanning, storage, and retention.
- Dashboard KPIs, check-in times, and several banner counts remain demo values until B8. Decide which values should be computed from authoritative records.
- Local mock feature data and IndexedDB note files are not migrated to the backend. Plan migration and orphan-reference handling before those features move.
