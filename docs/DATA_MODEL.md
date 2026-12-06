# Data model

The frontend is JavaScript; API-backed entities are validated in the Worker and constrained in SQLite. Retained legacy local data may contain display-name relations; current API relations use stable IDs and foreign keys where documented.

## Entities and fields

| Entity | Fields (type; required in initial seed unless marked optional) | Example |
|---|---|---|
| Notice | `id, name, description, date, audience, status: string` | `NTC-001`, `Published` |
| Student | `id, name, initials, color, course, batch, status, attendance, phone: string`; `prn, email, parentPhone, photo: string` optional | `STU-2401`, batch `Alpha Morning` |
| Admission | `id, name, initials, color, course, date, status, phone: string`; `prn, batch, email, parentPhone, courseFee: string/number` optional | `ADM-1028`, `New` |
| Batch | `id, name, course, trainer, schedule, students, status: string`; `feeAmount: string/number` optional | `BAT-01`, trainer `Vikram Singh` |
| Timetable entry | `id, name, activityType, batch, day, startTime, endTime, location, trainer, status: string` | `TMT-001`, `Monday`, `06:00` |
| Attendance | `id, studentId, name, batch, date, time, status: string` | `ATT-01`, `Present` |
| Ground/facility | `id, name, type, schedule, capacity, status: string` | `GRD-01`, capacity `40 cadets` |
| Ground log | API row: `id, student_id, batch_id, date, runs, shot_put, other, notes, created_by, created_at, updated_at`; unique `(student_id,date)`; JSON arrays contain validated activity objects | Batch is the student's current batch at save time; notes are nullable |
| Ground targets | Singleton row `id=1`; `run100m_max_s, run1600m_max_s, shot_put_min_m: number \| null`; `updated_by, updated_at` | Seeded with all targets `null` |
| Payment | `id, name, description, amount, date, status: string`; `studentId, receiptNumber: string` and `pendingFees: number \| null` optional | `INV-0812`, amount `₹4,500`, `Paid` |
| Student fee settings | Map of `studentId -> number \| string` | Initially empty |
| Payment QR | `feeQrCode: string` | Initially empty data URL/string |
| Trainer | `id, name, initials, color, role, specialization, batches, status: string`; `email: string` optional | `TR-01`, `On duty` |
| Note | API row: `id, title, subject, description, status, file_id, created_by, created_at, updated_at` | Note attachment references a file row |
| File metadata | API row: `id, r2_key, original_name, mime, size_bytes, sha256, purpose, uploaded_by, status, created_at, updated_at` | Object body is held in private R2; the key is never returned to clients |
| Exam (API) | `id, title, subject, description?, scheduled_at, closes_at?, duration_minutes, status, attachment_file_id?, created_by, archived_at?, created_at, updated_at` | `Draft`, `Scheduled`, or `Closed`; schedule stored as UTC |
| Exam batch | `exam_id, batch_id` composite key | One exam may target multiple batches |
| Exam question | `id, exam_id, position, text, options` (JSON array), `correct_index, created_at` | 2–6 options; zero-based correct index; one mark per question |
| Exam attempt | `id, exam_id, student_id, started_at, deadline_at, submitted_at?, status, score?, total?, violation_count, created_at, updated_at` | Unique per exam/student; status `InProgress`, `Submitted`, or `AutoSubmitted` |
| Exam answer | `attempt_id, question_id, selected_index?` composite key | Saved selection is zero-based; null means unanswered |
| Result (API) | `id, exam_id, student_id, attempt_id, score, total, percentage, rank, percentile, label, published_at?, created_at, updated_at` | One result per attempt and per exam/student; publication is explicit |
| Academy profile | `id, name, subtitle, address, phone, email, logo_file_id, fee_qr_file_id: string \| null` | Singleton API record; attached file purposes are validated |

Courses are API entities referenced by student/batch/admission records. Dashboard metrics are aggregated from API tables and are not persisted as separate entities.

## Observed enum-like values

These are values found in the initial seed and UI options, not enforced schema enums:

- Notice: `Published`, `Draft`; audience examples `All students`, `All batches`, or a batch name.
- Student: `Active`, `Fee due`.
- Admission: `New`, `Reviewing`, `Approved`, `Not Approved` (the approval workflow also uses `Pending` internally).
- Batch: `In progress`, `Completed`.
- Attendance: `Present`, `Absent`, `Late`, `Leave` (the current marking controls offer Present/Absent/Leave).
- Ground/facility: `Available`, `In use`.
- Payment: `Paid`, `Overdue`; other values may be entered through forms.
- Trainer: `On duty`, `On leave`.
- Note: `Published`, `Draft`.
- Exam: `Draft`, `Scheduled`, `Closed`.
- Exam attempt: `InProgress`, `Submitted`, `AutoSubmitted`.
- Result label: `Excellent`, `Good`, `Needs improvement`.
- Timetable: `Scheduled`, `Cancelled`.

## Derived and stored values

- Student and admin attendance rates: `round((Present + Late rows) / marked rows * 100)`; displays `—` when the denominator is zero.
- Attendance page monthly cards count records with each status; the current date/batch/session selection filters which rows are counted.
- Payment balance after a newly paid payment: `max(0, configured student total - sum of prior Paid payments - current payment amount)`. If no configured total exists, pending is `null` and receipt shows “Not set.”
- Student fee view's paid amount is the sum of that student's Paid payments; its balance is `max(0, configured total - paid amount)`, or `—` if no total is configured. Fee management uses the same sum and balance for each student.
- Receipt number: `VA-YYYYMM-####`, incremented from existing receipt numbers in the client. This is not concurrency-safe.
- Exam score is computed by the API from saved selected indexes and question correct indexes. Each question is one mark; attempt deadlines use server time and the earlier of duration expiry or close time.
- Exam rank is competition ranking (`RANK()` over descending score, with ties sharing rank and later ranks skipped). Percentile is rounded to one decimal from the count of strictly lower scores divided by total results. Percentage is rounded to one decimal; labels use academy result thresholds, defaulting to 85 and 60.
- Ground run average for a distance is the mean of valid positive run times for that distance; best/worst are min/max valid times. Shot-put average/best/worst are arithmetic mean/max/min of positive throw distances.
- Ground comparison baseline is the configured target when present; otherwise the average of each submitting student's average in the same batch/date. Run performance is below baseline when its average time is greater; shot-put performance is below baseline when its average distance is smaller. A missed configured target is “Below standard”; a missed peer baseline is “Below average”; otherwise it is “On track.” Missing entry is “No submission.”
- Dashboard fields are API aggregates scoped by role: admins receive active counts, today's attendance, monthly paid fees, outstanding balances, new admissions, upcoming exams, and a seven-day attendance trend; teachers receive assigned batches, students, today's timetable, recent absences, and their upcoming exams; students receive their attendance rate, own ground-log count, fee status/balance, latest published result, next timetable entries, and upcoming exams.
- Result publication is stored in `published_at`; student result reads are limited to published rows.

## Relationships and deletion

| Relationship | Current representation | Current delete behavior |
|---|---|---|
| Student -> batch | `students.batch_id` references the current batch | Active dependencies prevent batch archival; historical attendance/ground rows retain their batch snapshot. |
| Batch -> trainer | `batches.trainer_id`; timetable entries also reference batch/trainer IDs | Active dependencies prevent trainer archival while assigned; timetable references are validated. |
| Batch -> students | `students.batch_id` foreign key; one batch can have many students | Batch archival is blocked while active students remain. |
| Student -> attendance/ground logs/payments | API rows reference student IDs; ground logs also snapshot `batch_id` | Rows are retained; database foreign keys restrict hard deletion while referenced. |
| Student -> fee plan | `fee_plans.student_id`; retained legacy fee settings may be keyed by student ID | The API fee plan is persisted; legacy local fee values remain for B9 export. |
| Exam -> batches/questions/attempts/results | `exam_batches`, `exam_questions`, `exam_attempts`, and `results` use foreign keys | Exam deletion is an admin archive; attempts and results remain. Admin attempt reset deletes its answers and result and recomputes ranks. |
| Student -> exam attempt | `exam_attempts.student_id` and unique `(exam_id, student_id)` | Attempts are retained until an admin reset; one retake is then permitted. |
| Attempt -> answers/result | `exam_answers.attempt_id` and `results.attempt_id` are foreign keys | Reset deletes the attempt, saved answers, and result. |
| Note -> attachment | `notes.file_id` references an R2-backed `files` row | Note deletion removes the note and then its R2 object; failures leave a `deleting` row for scheduled retry. |
| Academy profile -> logo/fee QR | `academy_profile.logo_file_id` and `fee_qr_file_id` reference file IDs | Replacing or clearing an attachment queues the old file for deletion. Only the active logo is public. |
| Student -> photo | `students.photo_file_id` references a file ID | Replacing or clearing a photo queues the old file for deletion; reads are scoped through the student. |
| Notice -> records | No references in the current model | Notice delete affects only the notice. |
| Academy profile | Independent singleton-like array (initially one record) | No dependent records. |

```mermaid
erDiagram
  STUDENT }o--o| BATCH : "current batch"
  TRAINER ||--o{ BATCH : "trainer_id"
  STUDENT ||--o{ ATTENDANCE : "studentId/name"
  STUDENT ||--o{ GROUND_LOG : "student_id"
  BATCH ||--o{ GROUND_LOG : "batch_id snapshot"
  STUDENT ||--o{ PAYMENT : "studentId/name"
  STUDENT ||--o{ EXAM_ATTEMPT : "student_id"
  EXAM ||--o{ EXAM_BATCH : "exam_id"
  BATCH ||--o{ EXAM_BATCH : "batch_id"
  EXAM ||--o{ EXAM_QUESTION : "exam_id"
  EXAM ||--o{ EXAM_ATTEMPT : "exam_id"
  EXAM_ATTEMPT ||--o{ EXAM_ANSWER : "attempt_id"
  EXAM_ATTEMPT ||--o| RESULT : "attempt_id"
  EXAM ||--o{ RESULT : "exam_id"
  BATCH ||--o{ TIMETABLE : "batch_id"
  TRAINER ||--o{ TIMETABLE : "trainer_id"
  NOTE }o--o| FILE : "file_id"
  ACADEMY_PROFILE }o--o| FILE : "logo / fee QR"
  STUDENT }o--o| FILE : "photo"
```

Exam, attempt, answer, and result relationships are enforced by the B7 API database foreign keys. Remaining mock diagram links are logical/inferred relations rather than storage constraints. See [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md) for still-open legacy export and dashboard questions.
