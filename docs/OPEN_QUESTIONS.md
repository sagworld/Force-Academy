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
