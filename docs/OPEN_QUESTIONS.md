# Open Questions

## B2b transition behavior

- Admin, teacher, and student accounts can now authenticate. The seven master-data features—courses, trainers, batches, students, notices, facilities, and timetable—read and write through the API. Server policies determine which records each role can see.
- B3 admissions now use the API and are admin-only. Application saves do not create or mutate students; approval creates a separate student and login, links the application, and displays one-time credentials. Possible duplicates require explicit admin force approval. See `docs/API.md` for the supported transitions and idempotency behavior.
- Existing migrated collection data in `veer-academy-data` is intentionally left untouched for the B9 legacy export. New mock-feature changes are written to `veer-academy-data-v2`.
- The signed-in academy profile still supports name, subtitle, address, phone, and email only. Logo and QR editing are not implemented.

## Mock-feature limitations until B4–B8

These screens still use mock records and have not migrated their student or batch references to stable API IDs. When a reference no longer matches an API record, the UI shows a deleted-record fallback where available. The mock records are not synchronized with the master-data API:

- **Class Attendance:** historical rows may show “Deleted student” or “Deleted batch”; new marks remain local.
- **Fees & Payments:** payment and fee settings remain local; legacy payment rows may show “Deleted student”.
- **Ground Management — Daily training:** historical logs remain local and may show “Deleted student” / “Deleted batch”. The Facilities section is API-backed.
- **Results & Rankings:** results remain local and can show deleted student/batch fallbacks.
- **Examinations:** exam records and attempts remain local; batch choices are sourced from the API, but the exam itself is not migrated.
- **Notes:** note metadata and attachments remain local/IndexedDB-backed.
- **Dashboard and student overview:** metrics and historical details still combine mock data with API master data; they are not authoritative reports.

## Data relationships and deletion

- Courses, trainers, batches, and students use API IDs and archive/restore. Archiving a student or trainer disables the linked login and removes its sessions. The API blocks archiving courses, trainers, or batches while active dependencies remain.
- Notices, facilities, and timetable entries are hard-deleted through the API.
- Remaining mock-backed delete actions do not cascade: attendance and ground logs may retain old student IDs; payments and results may retain old names; and mock fee settings may retain old keys.
- Mock examinations do not have a persisted attempt relationship to migrate. Mock notes delete their IndexedDB attachment before removing the note record; if attachment deletion fails, the note is retained.

## Domain model and remaining validations

- Admissions now store optional API course and batch IDs. Approval requires an active course; a selected batch must belong to that course. Fee plans are created during approval only when the application contains a positive fee; payment behavior remains for the later fees phase.
- Attendance uniqueness per student/date, fee currency/rounding/refunds, receipt sequencing, exam timing/attempt rules, and ranking/percentile calculations need authoritative server rules in B4–B8.
- Exam duration is descriptive today; the client has no timer or persisted attempt. Browser tab-switch/copy restrictions can be bypassed and are not security controls.
- File limits are inconsistent: notes allow up to 1 GiB, examination attachments up to 1 MiB, and the exam preview path has no common size cap. Define server-side MIME/size limits, malware scanning, storage, and retention.
- The fee parser removes currency characters client-side; define canonical decimal precision, negative/invalid amount handling, and partial/overpayment/refund behavior.
- Dashboard KPIs, check-in times, and several banner counts remain demo values. Decide which values should be computed from authoritative records.
- Local mock feature data and IndexedDB note files are not migrated to the backend. Plan migration and orphan-reference handling before those features move.
