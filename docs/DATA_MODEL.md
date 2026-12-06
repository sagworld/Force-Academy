# Data model

The app is JavaScript and has no runtime schema validator. The types below are inferred from the initial seed and the UI/service code; optional means a field may be absent from the initial record or later UI input. Several relations are display-name strings rather than enforced foreign keys.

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
| Ground log | `id, studentId, name, batch, date: string`; `runs: {id, distanceMeters:number, timeSeconds:number}[]`; `shotPutThrows: {id, distanceMeters:number}[]`; `otherActivities: {id,name,details}[]`; `notes: string` | A 100 m run in 16.8 seconds and three shot-put throws |
| Ground targets | `run100mMaxSeconds, run1600mMaxSeconds, shotPutMinMeters: number \| null` | All initially `null` |
| Payment | `id, name, description, amount, date, status: string`; `studentId, receiptNumber: string` and `pendingFees: number \| null` optional | `INV-0812`, amount `₹4,500`, `Paid` |
| Student fee settings | Map of `studentId -> number \| string` | Initially empty |
| Payment QR | `feeQrCode: string` | Initially empty data URL/string |
| Trainer | `id, name, initials, color, role, specialization, batches, status: string`; `email: string` optional | `TR-01`, `On duty` |
| Note | API row: `id, title, subject, description, status, file_id, created_by, created_at, updated_at` | Note attachment references a file row |
| File metadata | API row: `id, r2_key, original_name, mime, size_bytes, sha256, purpose, uploaded_by, status, created_at, updated_at` | Object body is held in private R2; the key is never returned to clients |
| Examination | `id, name, subject, date, students, duration, status: string`; `questionCount: number`, `questions: Question[]`, attachment optional | `EX-202`, `60 min`, Upcoming |
| Question | `text: string`, `options: string[]`, `answer: string`; attachment `{name,type,size,data}` optional | Initial exam has three questions |
| Result | `id, name, initials, color, score, percentile, batch, status: string`; `studentId, examinationId` optional | `RK-01`, `94 / 100`, `98.4%` |
| Academy profile | `id, name, subtitle, address, phone, email, logo_file_id, fee_qr_file_id: string \| null` | Singleton API record; attached file purposes are validated |

Courses are labels embedded in student/batch/admission records; there is no Course entity or service. Dashboard metrics and check-in times are demo-only data, not persisted entities.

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
- Examination: `Upcoming`, `Completed`.
- Result: `Excellent`, `Good`.
- Timetable: `Scheduled`, `Cancelled`.

## Derived and stored values

- Student attendance rate on the student dashboard: `round(present attendance rows / all that student's attendance rows * 100)`; displays `—` when no rows exist. Student `attendance` strings in the initial seed are stored display values.
- Attendance page monthly cards count records with each status; the current date/batch/session selection filters which rows are counted.
- Payment balance after a newly paid payment: `max(0, configured student total - sum of prior Paid payments - current payment amount)`. If no configured total exists, pending is `null` and receipt shows “Not set.”
- Student fee view's paid amount is the sum of that student's Paid payments; its balance is `max(0, configured total - paid amount)`, or `—` if no total is configured. Fee management uses the same sum and balance for each student.
- Receipt number: `VA-YYYYMM-####`, incremented from existing receipt numbers in the client. This is not concurrency-safe.
- Exam score shown in the exam runner: count of answers equal to each question's `answer`, out of question count. There is no timer-backed mark or persisted attempt in the current runner.
- Ground run average for a distance is the mean of valid positive run times for that distance; best/worst are min/max valid times. Shot-put average/best/worst are arithmetic mean/max/min of positive throw distances.
- Ground comparison baseline is the configured target when present; otherwise the average of each submitting student's average in the same batch/date. Run performance is below baseline when its time is greater; shot-put performance is below baseline when its distance is smaller. A configured-target miss is labeled “Below standard”; a peer-average miss is “Below average”; otherwise it is “On track.” Missing entry is “No submission.”
- Teacher dashboard cards are counts (`batches.length`, assigned students, today's schedule, recent absences); student training sessions equals own log count, fee status is based on whether any payment is Overdue / any payments exist, and latest result is the first filtered result.
- Percentile, result status, and rankings in the results list are stored strings, not derived calculations.
- Main admin dashboard demo metrics and check-in times come from `dashboard/data/dashboardMockData.js`.

## Relationships and deletion

| Relationship | Current representation | Current delete behavior |
|---|---|---|
| Student -> batch | Student batch name; attendance/log/result/payment references may use student ID or name | Deleting a student removes only the student row. Historical rows and fee-map entries remain. Views should label missing references `Deleted student`. |
| Batch -> trainer | Trainer name on batch/timetable | Deleting a batch/trainer does not update other records; missing names display as deleted references where rendered. |
| Batch -> students | Student `batch` display string; one batch can have many students | No cascade. |
| Student -> attendance/ground logs/results/payments | One student can have many entries; some records use `studentId`, others use name | No cascade; history retained. |
| Student -> fee amount | Keyed map by student ID | Student deletion leaves the fee-map key. |
| Examination -> results | No stable exam relation in the initial result records | Deleting an examination removes only that exam; existing results remain. |
| Note -> attachment | `notes.file_id` references an R2-backed `files` row | Note deletion removes the note and then its R2 object; failures leave a `deleting` row for scheduled retry. |
| Academy profile -> logo/fee QR | `academy_profile.logo_file_id` and `fee_qr_file_id` reference file IDs | Replacing or clearing an attachment queues the old file for deletion. Only the active logo is public. |
| Student -> photo | `students.photo_file_id` references a file ID | Replacing or clearing a photo queues the old file for deletion; reads are scoped through the student. |
| Notice -> records | No references in the current model | Notice delete affects only the notice. |
| Academy profile | Independent singleton-like array (initially one record) | No dependent records. |

```mermaid
erDiagram
  STUDENT }o--o| BATCH : "batch name"
  TRAINER ||--o{ BATCH : "trainer name"
  STUDENT ||--o{ ATTENDANCE : "studentId/name"
  STUDENT ||--o{ GROUND_LOG : "studentId/name"
  STUDENT ||--o{ PAYMENT : "studentId/name"
  STUDENT ||--o{ RESULT : "name; optional studentId"
  BATCH ||--o{ TIMETABLE : "batch name"
  TRAINER ||--o{ TIMETABLE : "trainer name"
  NOTE }o--o| FILE : "file_id"
  ACADEMY_PROFILE }o--o| FILE : "logo / fee QR"
  STUDENT }o--o| FILE : "photo"
```

There is no examination-to-result foreign key in the current shape. All diagram links are logical, inferred relations; most are not foreign keys in storage. See [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md) before choosing backend constraints.
