# Academy API

Base URL: `/api/v1`. Requests that change data must include the exact configured `Origin`. The API is same-origin and does not enable CORS.

## Conventions

- Successful single-resource responses use `{ "data": {} }`. Lists use `{ "data": [], "meta": { "total": 0, "page": 1, "pageSize": 20 } }`.
- Creates return `201`; deletes return `204` with no body.
- Errors use `{ "code": "...", "message": "...", "details"?: {}, "requestId": "..." }`.
- List pagination defaults to `page=1&pageSize=20`; `pageSize` is capped at 100. `search` searches the resource's text fields. `sort` accepts only resource-specific `field:asc` or `field:desc` values.
- Resource list filters are limited to the supported fields described below. `includeArchived=true` is admin-only. Archived records are omitted by default.
- Request bodies reject unknown fields, trim strings, and enforce field length limits. `PUT` accepts a non-empty partial object.
- JSON request bodies are limited to 1 MiB and larger requests return `413 PAYLOAD_TOO_LARGE`. Multipart uploads use their purpose-specific file limits instead.
- IDs are server-generated prefixed ULIDs. Timestamps are UTC ISO strings.
- Resource access follows the role scopes documented below. Out-of-scope detail reads return 404 rather than revealing a record.

## Authentication and academy profile

| Method and path | Access | Notes |
| --- | --- | --- |
| `POST /auth/login` | Public | `{ "identifier": "admin@example.test", "password": "..." }`; sets the host-only `__Host-vasid` session cookie. |
| `POST /auth/logout` | Signed in | Deletes the current session. |
| `GET /auth/me` | Signed in | Returns the authenticated user and password-change state. |
| `POST /auth/change-password` | Signed in | `{ "currentPassword": "...", "newPassword": "..." }`. |
| `POST /users/:id/reset-password` | Admin | Returns a one-time temporary password. Linked student/trainer reset endpoints return `{ "data": { "loginId": "...", "temporaryPassword": "..." } }`. |
| `GET /public/branding` | Public | Returns academy name, subtitle, and `hasLogo`. |
| `GET /public/branding/logo` | Public | Streams only the active academy logo; returns 404 when none is set. Cached for 5 minutes. |
| `GET /academy-profile` | Signed in | Returns the academy profile, including its automatically assigned permanent `academyCode`. |
| `PUT /academy-profile` | Admin | Updates profile fields and optionally attaches/clears `logoFileId` and `feeQrFileId`. Each ID must reference a pending file with the matching purpose. |

The standard deployment runs in academy mode (`APP_MODE=academy`, the default). A separate Prime portal uses `APP_MODE=prime` and its own database. Prime accounts are provisioned with `npm run prime:user-sql -- --login-id <id> --name <name> --generate-password`; they can access only the Prime paper-setting APIs. Academy accounts cannot sign in to a Prime-mode portal, and Prime accounts cannot use academy APIs.

`/auth/*` responses are marked `Cache-Control: no-store`. Passwords and password hashes are never included in audit details. Login is limited to 20 requests per 10 minutes per client IP; password changes are limited to 10 requests per hour per user. File uploads are limited to 60 requests per hour per user. Limits are enforced atomically in D1. A rejected request returns `429 RATE_LIMITED` with a `Retry-After` header. Login limits are keyed by a SHA-256 digest of `CF-Connecting-IP`; local requests without that header share a fixed local key.

## Master data

| Resource | Collection methods | Editable fields | List filters and sort fields |
| --- | --- | --- | --- |
| Admissions | `GET, POST /admissions`; `GET, PUT, DELETE /admissions/:id`; `POST /admissions/:id/approve`; `POST /admissions/:id/unapprove` | `name`, `fatherName`, `motherName`, `dateOfBirth`, `birthPlace`, `gender`, `maritalStatus`, `spouseName`, `address`, `phone`, `email`, `aadhaarNumber`, `casteCategory`, `caste`, `education`, `photoFileId`, `termsAccepted`, `parentPhone`, `courseId`, `batchId`, `courseFeePaise`, `status`, `appliedOn` | Admin only. Filter: `status`. Unfiltered lists omit Approved applications; use `status=Approved` to review them. Sort: `code`, `name`, `status`, `appliedOn`, `createdAt`, `updatedAt`, `courseName`. |
| Courses | `GET, POST /courses`; `GET, PUT, DELETE /courses/:id`; `POST /courses/:id/restore` | `name`, `defaultFeePaise`, `status` | Filter: `status`. Sort: `name`, `status`, `createdAt`. |
| Trainers | `GET, POST /trainers`; `GET, PUT, DELETE /trainers/:id`; `POST /trainers/:id/restore`; `POST /trainers/:id/reset-password` | `name`, `email`, `phone`, `specialization`, `roleTitle`, `status`, `color`; create also requires `loginId`; create and update may include `batchIds` | Filter: `status`. Sort: `name`, `status`, `specialization`, `createdAt`. |
| Batches | `GET, POST /batches`; `GET, PUT, DELETE /batches/:id`; `POST /batches/:id/restore` | `name`, `courseId`, `trainerId`, `scheduleText`, `status`, `feePaise` | Filters: `status`, `courseId`, `trainerId`. Sort: `name`, `status`, `courseName`, `createdAt`. |
| Students | `GET, POST /students`; `GET, PUT, DELETE /students/:id`; `POST /students/:id/restore`; `POST /students/:id/reset-password` | `name`, `email`, `phone`, `parentPhone`, `courseId`, `batchId`, `status`, `joinedOn`, `photoFileId` | Filters: `status`, `courseId`, `batchId`. Sort: `name`, `prn`, `status`, `joinedOn`, `createdAt`. |
| Notices | `GET, POST /notices`; `GET, PUT, DELETE /notices/:id` | `title`, `description`, `audienceType`, `batchId`, `status`, `publishedOn` | Admins have full access. Teachers can read and create Published notices only for their assigned batches; students can read published notices in scope. Only admins can edit or delete. Filters: `status`, `audienceType`, `batchId`. Sort: `title`, `status`, `publishedOn`, `createdAt`. |
| Facilities | `GET, POST /facilities`; `GET, PUT, DELETE /facilities/:id` | `name`, `type`, `scheduleText`, `capacity`, `status` | Filters: `status`, `type`. Sort: `name`, `type`, `status`, `createdAt`. |
| Timetable | `GET, POST /timetable`; `GET, PUT, DELETE /timetable/:id` | `title`, `activityType`, `batchId`, `trainerId`, `dayOfWeek`, `startTime`, `endTime`, `location`, `status` | Filters: `status`, `batchId`, `trainerId`, `dayOfWeek`. Sort: `title`, `dayOfWeek`, `startTime`, `status`, `createdAt`. |

## Student selections

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /selections` | Admin | Lists selected students with `studentName`, `photoFileId`, and their `post`. |
| `POST /selections` | Admin | `{ "studentId": "stu_...", "post": "Forward" }`; the student must be active. One student may have different posts, but the same post cannot be added twice for that student. |
| `DELETE /selections/:id` | Admin | Removes a selection entry. |

The admin dashboard includes all selection entries. Student photos use the existing private student-photo file flow; missing photos display initials.

`courseId`, `batchId`, and `trainerId` reference existing non-archived records. A trainer's optional `batchIds` array assigns multiple active batches to that trainer; a batch can be assigned to only one trainer, and assigning a batch already owned by another trainer returns a conflict. Prices are integer paise. Student PRNs are generated as `SCA` plus at least four digits; do not send a PRN in the request. New student and trainer responses include their one-time credentials:

```json
{
  "data": {
    "id": "stu_01J...",
    "prn": "SCA0001",
    "name": "Aarav Sharma",
    "credentials": {
      "loginId": "SCA0001",
      "temporaryPassword": "..."
    }
  }
}
```

Trainer creation accepts a login ID and returns the analogous `credentials` object. Temporary passwords must not be stored or logged by clients.

Admissions are admin-only, including reads. Their application code is server-generated as `ADM-` plus at least four digits. `courseId` and `batchId` may be null while an application is being reviewed; an active `courseId` is required for approval. `courseFeePaise` is optional and non-negative. `PUT` cannot approve an application: allowed status changes are `New` to `Reviewing`, `New` or `Reviewing` to `Not Approved`, and `Not Approved` to `Reviewing`. Approved admissions cannot be edited or deleted.

New applications require `termsAccepted: true`, complete applicant details, a 12-digit `aadhaarNumber`, and a pending `student_photo` `photoFileId`. The server records `termsAcceptedAt` and activates the photo on save. Aadhaar is omitted from create and list responses; an admin-only detail read returns it when needed.

`POST /admissions/:id/approve` creates a new student and linked login; it never merges or updates a possible duplicate. If a non-archived student has the same normalized name and phone, the API returns `409 CONFLICT` with `details.possibleDuplicateStudentId`. An admin may explicitly continue with `POST /admissions/:id/approve?force=true`. Approval returns the student's one-time credentials only on creation:

`POST /admissions/:id/unapprove` returns an Approved application to Reviewing, archives the linked student, disables the linked login, and invalidates its sessions. Student and admission history are retained. The application is detached from the archived student and is available again in the regular admission list; approved applications remain accessible through the `status=Approved` filter until unapproved.

```json
{
  "data": {
    "student": { "id": "stu_01J...", "prn": "SCA0001", "name": "Aarav Sharma" },
    "credentials": { "loginId": "SCA0001", "temporaryPassword": "..." }
  }
}
```

Re-approving an application with an existing `studentId` is idempotent and returns `credentials: null`. A positive application fee creates the student's initial `fee_plans` row.

## Fees, payments, and receipts

All amounts in API requests and responses are integer paise. The browser converts between paise and rupees in the fee mapper.

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /fees/payments` | Admin, owning student | Filters: `studentId`, `status` (`Paid`, `Pending`, `Overdue`, `Void`), `from`, `to`, `method`; pagination and sort fields: `studentName`, `prn`, `status`, `paidOn`, `dueOn`, `amountPaise`, `method`, `createdAt`. Includes `studentName` and `prn`. |
| `GET /fees/payments/:id` | Admin, owning student | Out-of-scope and teacher reads return `404`. |
| `POST /fees/payments` | Admin | `{ studentId, amountPaise, status, method, description, paidOn?, dueOn?, reference? }`. `amountPaise` must be positive. Send an `Idempotency-Key` header to make retries safe; the same key and body returns the existing payment, and a different body returns `409`. A `Paid` payment receives a server-generated receipt number; paid dates cannot be in the future in the configured time zone. |
| `PUT /fees/payments/:id` | Admin | Only `Pending` and `Overdue` payments can be updated; editable fields are `amountPaise`, `dueOn`, `description`, and `method`. Paid records are immutable. |
| `POST /fees/payments/:id/mark-paid` | Admin | `{ paidOn?, method, reference? }`; converts a due record into a payment received and calculates the receipt and post-payment balance. |
| `POST /fees/payments/:id/void` | Admin | `{ reason }`, with a required 3–200 character reason. Void records do not count toward paid totals; a former paid record retains its receipt number, but its receipt endpoint is no longer available. Payments cannot be deleted. |
| `GET /fees/payments/:id/receipt` | Admin, owning student | Paid records only. Returns `receiptNo`, `paidOn`, `amountPaise`, `method`, `reference`, `description`, `balanceAfterPaise`, nested student name/PRN/course/batch, and academy name/address/phone/email. |
| `GET /fees/plans/:studentId` | Admin, owning student | Returns `{ studentId, totalPaise }`; `totalPaise` is `null` when no plan exists. |
| `PUT /fees/plans/:studentId` | Admin | `{ totalPaise }`, a non-negative integer. |
| `GET /fees/summary?studentId=...` | Admin, owning student | Returns `{ totalPaise, paidPaise, balancePaise, overpaidPaise, feeStatus, lastPaymentOn }`. `feeStatus` is `Paid up`, `Fee due`, or `No plan`. A missing plan has a `null` balance. |
| `GET /fees/overview` | Admin | Filters: `batchId`, `search`, `feeStatus`; paginated and sorted student balances. The endpoint uses grouped joins and returns plan total, paid, balance, and fee status. |

`Paid` means funds received and is the only status included in paid totals. `Pending` and `Overdue` are due records; `Void` is cancelled. Balance is `max(0, plan total - sum of Paid amounts)`. Without a plan, balance is `null`. Overpayment is permitted, recorded as `overpaidPaise`, and does not add a penalty. Receipt numbers use `SCA-YYYYMM-NNNN`, with the month determined by `paidOn` in the configured time zone and a per-month atomic counter.

Only admins can manage fee plans and payments. Students can read only their own payments, plan, summary, and paid receipts. Teachers receive `404` for all fee endpoints. Successful fee-plan and payment mutations append `fee_plan_set`, `payment_created`, `payment_marked_paid`, and `payment_voided` audit events; audit details include IDs and amounts, not personal data.

## Files and private object storage

The only object-storage binding is the private R2 bucket `FILES`. Do not enable public bucket access, an `r2.dev` URL, or a public custom domain. File responses are streamed through the API after authorization.

| Method and path | Access | Notes |
| --- | --- | --- |
| `POST /files` | Admin/teacher by purpose | Multipart fields: `file`, `purpose`. Purposes: `note_attachment`, `exam_attachment`, `logo`, `fee_qr`, `student_photo`. Returns `{ id, name, mime, sizeBytes, purpose }`; new files are pending. |
| `GET /files/:id/content` | Signed-in, owning resource scope | Streams file content; unauthorized or out-of-scope files return 404. Documents use `Content-Disposition: attachment`; images use inline disposition. All private responses use `nosniff` and `private, no-store`. |

Upload purpose permissions and limits:

| Purpose | Upload roles | Maximum size | Allowed content |
| --- | --- | --- | --- |
| `note_attachment` | Admin, teacher | 25 MiB | PDF, TXT, MD, DOC, DOCX |
| `exam_attachment` | Admin, teacher | 5 MiB | PDF, TXT, MD, DOC, DOCX |
| `logo` | Admin | 1 MiB | PNG, JPEG, WEBP, GIF |
| `fee_qr` | Admin | 1 MiB | PNG, JPEG, WEBP |
| `student_photo` | Admin | 1 MiB | PNG, JPEG, WEBP |

The server validates extension, declared MIME type, and file signature; TXT/MD must be valid UTF-8 without NUL bytes. Empty and oversized uploads are rejected. Object keys are random and never contain the original filename; the sanitized original name is retained only as metadata. Files become active when attached to a note, academy profile, or student. Replacing/clearing an attachment queues the old file for deletion. Daily cleanup removes up to 200 pending files older than one hour and up to 200 deleting files.

Download scopes:

- Pending files: uploader only.
- Note attachments: admin; teacher for their own notes or any Published note; student for Published notes only.
- Academy logo: any signed-in user and the public branding logo endpoint.
- Fee QR: admin and students.
- Student photo: admin; teacher when the student is in an assigned batch; the owning student.

## Notes

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /notes` | Signed in | Filters: `search`, `subject`, `status` (`Published`, `Draft`); paginated and sorted by allowlisted note fields. Admin sees all, teacher sees own plus Published, student sees Published notes with active attachments only. |
| `GET /notes/:id` | Signed in | Uses the same role scope as the list; out-of-scope notes return 404. DTO includes an attachment object or `null` and a `canManage` flag for the current user. |
| `POST /notes` | Admin, teacher | `{ title, subject, description, status?, fileId? }`. An attachment must be a pending `note_attachment` uploaded by the caller, unless the caller is admin. |
| `PUT /notes/:id` | Admin, owning teacher | Non-empty partial update of note metadata and/or `fileId`; out-of-scope notes return 404. |
| `PATCH /notes/:id/publication` | Admin, owning teacher | `{ published: boolean }`; audits publication changes. |
| `DELETE /notes/:id` | Admin, owning teacher | Deletes the note and then its attached R2 object. If R2 deletion fails, the file remains queued for scheduled cleanup. |

Profile and student updates accept `logoFileId`, `feeQrFileId`, and `photoFileId` respectively. The API validates both active attachment purpose and status; clients cannot set an R2 key or mark a file active.

## Attendance

Attendance records are unique per student and date. `batchId` records the batch at the time of marking, so moving or archiving a student does not remove historical attendance. Dates use `YYYY-MM-DD` in the configured `TIMEZONE` (currently `Asia/Kolkata`). Status values are `Present`, `Absent`, `Late`, and `Leave`.

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /attendance` | Signed in | Filters: `date`, `from`, `to`, `batchId`, `studentId`, `status`; pagination and sort fields: `date`, `studentName`, `batchName`, `status`, `markedAt`, `createdAt`. Includes `studentName` and `batchName`. |
| `GET /attendance/:id` | Signed in | Admins read all records, teachers read assigned batches, students read only themselves. Out-of-scope records return `404`. |
| `GET /attendance/roster?batchId=...&date=YYYY-MM-DD` | Admin, assigned teacher | Returns active students for that batch and their status for that date, if already marked. An inaccessible batch returns `404`. |
| `POST /attendance/batch-save` | Admin, assigned teacher | Saves 1–200 records in one JSON-backed upsert statement. Every student must be active in the selected batch. Future dates are rejected; teachers may edit dates from seven days ago through today. |
| `PUT /attendance/:id` | Admin, assigned teacher | `{ "status": "Late" }`; teachers may edit only within the seven-day window. Out-of-scope records return `404`. |
| `DELETE /attendance/:id` | Admin | Permanently deletes one record. |
| `GET /attendance/summary` | Signed in | Optional filters: `batchId`, `studentId`, `from`, `to`; `groupBy=student` returns per-student counts. Students are restricted to themselves, teachers to assigned batches. Explicit out-of-scope filters return `404`. |

Batch-save request:

```json
{
  "date": "2026-12-03",
  "batchId": "bat_01J...",
  "records": [
    { "studentId": "stu_01J...", "status": "Present" },
    { "studentId": "stu_02J...", "status": "Late" }
  ]
}
```

Attendance summaries return `present`, `late`, `absent`, `leave`, and `total`. `percentage` is `round((present + late) / total * 100)` and is `null` when the total is zero. For example:

```json
{
  "data": {
    "present": 12,
    "late": 2,
    "absent": 3,
    "leave": 1,
    "total": 18,
    "percentage": 78
  }
}
```

`attendance_saved` audits contain only `batchId`, `date`, record count, and whether an existing row was updated. `attendance_updated` records changed field names, and `attendance_deleted` has no personal data in its details.

Example list request:

```http
GET /api/v1/students?page=1&pageSize=20&search=aarav&sort=name:asc&status=Active
Cookie: __Host-vasid=...
```

Example batch creation:

```json
{
  "name": "Foundation 2026",
  "courseId": "crs_01J...",
  "trainerId": "trn_01J...",
  "scheduleText": "Monday and Wednesday, 16:00",
  "status": "In progress",
  "feePaise": 1250000
}
```

Example notice creation:

```json
{
  "title": "Holiday notice",
  "description": "The academy will be closed on Friday.",
  "audienceType": "all",
  "status": "Published",
  "publishedOn": "2026-01-15"
}
```

For `audienceType: "batch"`, `batchId` is required; all-audience notices must not have a batch ID.
Teachers must use `audienceType: "batch"` with a batch assigned to their trainer account. They cannot create Draft or academy-wide notices.

Example timetable entry:

```json
{
  "title": "Mathematics",
  "activityType": "Class",
  "batchId": "bat_01J...",
  "trainerId": "trn_01J...",
  "dayOfWeek": "Tuesday",
  "startTime": "15:00",
  "endTime": "16:00",
  "location": "Room 1",
  "status": "Scheduled"
}
```

Scheduled entries cannot overlap another scheduled entry on the same day when sharing a batch or trainer. Admins may explicitly bypass this check with `?force=true`; cancelled entries do not participate in overlap checks.

## Ground management

Migration `0009_ground_management.sql` adds ground logs and a singleton row of configurable performance targets. Logs retain the student's batch at save time and are unique by `(student_id, date)`. `runs`, `shotPut`, and `other` are JSON arrays; the API validates each activity and returns decoded arrays with a server-computed `analysis`.

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /ground/logs` | Signed in | Paginated; filters: `date`, `from`, `to`, `batchId`, `studentId`; allowlisted sort fields: `date`, `studentName`, `batchName`, `createdAt`, `updatedAt`. Admins see all logs, teachers see assigned batches, students see only their own. Out-of-scope detail/filter reads return 404. Each row includes student and batch names and `analysis`. |
| `GET /ground/logs/:id` | Signed in | Same role scope as the collection; out-of-scope logs return 404. |
| `PUT /ground/logs` | Admin, assigned teacher | `{ studentId, date, runs, shotPut, other, notes }`; upserts by student/date and snapshots the student's current batch. Student must be active. Admins may write any non-future date; teachers may write from seven days ago through today. Students cannot write. |
| `DELETE /ground/logs/:id` | Admin | Permanently deletes one log; out-of-scope or missing IDs return 404. |
| `GET /ground/logs/compare?batchId=...&date=YYYY-MM-DD` | Admin, assigned teacher | Returns the active batch roster, each student's log and analysis, or `"No submission"`. Inaccessible batches return 404. |
| `GET /ground/targets` | Signed in | Returns the configured targets; students may read them. |
| `PUT /ground/targets` | Admin, teacher | Sets `run100mMaxSeconds`, `run1600mMaxSeconds`, and `shotPutMinMeters`; each value is `null` or positive. Students cannot update targets. |

Validation limits: at most 20 runs (integer distance 1–10,000 m, positive time up to 36,000 seconds), 20 shot-put throws (positive distance up to 100 m), 10 other activities (name up to 80 characters, details up to 500), and 1,000 note characters. Dates are `YYYY-MM-DD` in the configured time zone; future dates are rejected. Admins may edit historical dates; teachers are limited to the seven-day window.

Run averages, best (lowest time), and worst (highest time), and shot-put averages, best (highest distance), and worst (lowest distance) are calculated by the shared analysis function. A configured target takes precedence; otherwise, the baseline is the average of each submitting student's metric average in the same batch/date. Missed run-time targets and peer averages, and missed shot-put distance baselines, are labeled `Below standard` or `Below average`, respectively; other submissions are `On track`. A roster student without a log is `No submission`. Peer baselines are loaded with two aggregate queries.

Successful log saves, log deletes, and target updates append `ground_log_saved`, `ground_log_deleted`, and `ground_targets_updated` audit events. Log-save/delete details include only batch ID and date; target-update details contain no personal data.

## Dashboard

`GET /dashboard` is available to any signed-in user and returns only the fields for that user's role. Aggregations run as batched D1 statements (7 for admin, 5 for teacher, 6 for student), below the 12-query limit.

| Role | Returned fields |
| --- | --- |
| Admin | `activeStudents`, `activeTrainers`, `inProgressBatches`, `todayAttendance` (Present/Late count, marked count, absent count, rate), `feesCollectedThisMonthPaise`, `totalOutstandingPaise`, `newAdmissions`, `upcomingExams` (next seven days), and `attendanceTrend` (seven days; rate is `null` when no rows are marked). |
| Teacher | `assignedBatches`, `studentCount`, `todayTimetable`, `recentAbsences` (last seven days, at most 10), and `upcomingExams` created by that teacher. |
| Student | `attendance` (own Present/Late rate), `trainingSessions` (own ground-log count), `fees` (fee status and balance), `latestPublishedResult`, `nextTimetableEntries`, and `upcomingExams` for the student's batch. |

All dates and attendance-day boundaries use the configured time zone. Fee totals include only Paid payments. Dashboard response fields are computed by the API; clients do not compose data from other feature APIs.

## Examinations, attempts, and results

Migration `0008_exams_results.sql` adds the exam, batch assignment, question, attempt, answer, and result tables. All timestamps are UTC ISO strings. The exam editor accepts and displays schedule values in India Standard Time and converts them to UTC in its mapper.

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /exams` | Admin, teacher, student | Paginated; filters `search`, `subject`, `status`; allowlisted sort fields are `title`, `subject`, `scheduledAt`, `durationMinutes`, `status`, and `createdAt`. Admins see academy exams and approved Prime exams; pending/rejected Prime papers are shown in the approval workflow instead. Teachers see exams they created whose batches are assigned to them. Students see open Scheduled exams, upcoming Prime exams after approval, and exams they have attempted. Student DTOs never include questions or correct answers. |
| `GET /exams/:id` | Admin, owning teacher, eligible student | Admin and owner teacher receive the full exam and `correctIndex`; students receive no question data. Out-of-scope or archived exams return 404. |
| `POST /exams` | Admin | Creates a Draft. Requires `title`, `subject`, `scheduledAt`, and `durationMinutes`; optional values are `description`, `closesAt`, `batchIds`, and `attachmentFileId`. |
| `PUT /exams/:id` | Admin, owning teacher | Non-empty partial update of exam fields, batch assignments, or attachment. |
| `PUT /exams/:id/questions` | Admin, owning teacher | Replaces the complete question list. At most 100 questions; text is at most 1,000 characters, and each question has 2–6 options of at most 300 characters. Returns 409 once an attempt exists. |
| `POST /exams/:id/status` | Admin, owning teacher | `{ "status": "Draft" \| "Scheduled" \| "Closed" }`. Scheduling requires at least one question and one batch. |
| `GET /exams/approval-queue` | Admin, teacher assigned to every requested batch | Returns pending Prime papers with questions and answer keys for review. |
| `POST /exams/:id/approval` | Admin, teacher assigned to every requested batch | `{ "status": "Approved" \| "Rejected", "note"?: "..." }`. Approval schedules the exam; rejection leaves it hidden as a Draft. |
| `DELETE /exams/:id` | Admin | Archives the exam; it does not delete attempts or results. |
| `POST /exams/:id/start` | Owning student in an assigned batch | Requires an open Scheduled exam. Server sets `startedAt` and `deadlineAt = min(start + duration, closesAt)`. A new attempt returns 201; a repeated start for an InProgress attempt returns 200 with the same deadline. A previously submitted attempt returns 409. Questions contain only `id`, `position`, `text`, and `options`. |
| `PUT /attempts/:id/answers` | Attempt owner | `{ "answers": [{ "questionId": "...", "selectedIndex": 0 }] }`; validates exam membership and option bounds, then saves all supplied answers in one `json_each` upsert. After deadline, finalizes as AutoSubmitted and returns 409. |
| `POST /attempts/:id/submit` | Attempt owner | Optional final `answers` and advisory `violationCount`. Saves supplied answers and grades once. Repeated submits return the stored outcome. A submit at or after the deadline is AutoSubmitted. |
| `GET /attempts/:id` | Attempt owner | Returns status and safe question/options data with the learner’s saved selections. Published score details are included only after publication. Never returns correct answers. Expired attempts are lazily finalized before the response. |
| `GET /exams/:id/attempts` | Admin, owning teacher | Paginated roster with attempt status, score, and violation count. |
| `DELETE /attempts/:id` | Admin | Resets an attempt and its answers/result so the student can retake. Rankings are recomputed. |
| `GET /results` | Admin, teacher, student | Paginated; filters `examId`, `batchId`, and `studentId`; allowlisted sort fields are `studentName`, `prn`, `examTitle`, `batchName`, `score`, `percentage`, `rank`, `percentile`, and `publishedAt`. Teachers see their exams’ results; students see their own published results only. |
| `GET /results/:id` | Admin, owning teacher, result owner | Same result scope as the collection endpoint. |
| `POST /exams/:id/results/publish` | Admin, owning teacher | Publishes all current results. Results created later remain unpublished until this endpoint is called again. |
| `POST /exams/:id/results/unpublish` | Admin, owning teacher | Hides all exam results from students. |

`durationMinutes` is an integer from 1 to 600. `status` is `Draft`, `Scheduled`, or `Closed`. Questions use zero-based `correctIndex`; answers use zero-based `selectedIndex`. Every question is worth one mark. Scores are computed in SQL from saved answers. Competition rank uses `RANK()` over descending score; percentile is `ROUND(100 * count(strictly lower scores) / result count, 1)`. Percentage is rounded to one decimal. Labels use `academy_profile.settings.resultThresholds.excellent` and `.good`, falling back to 85 and 60.

The daily scheduled handler finalizes at most 200 overdue InProgress attempts per run. Violation counts are advisory and do not affect grading. `exam_attachment` downloads use the private file route; students may download only after starting an attempt, while it remains InProgress or after submission. Exam attachments must be uploaded with purpose `exam_attachment`; attaching an uploader-owned pending file activates it.

Migration `0010_production_hardening.sql` adds the D1-backed `rate_limits` table and its cleanup index. The daily scheduled handler removes at most 200 expired rate-limit rows per run.

Exam audit actions include `exam_received_for_approval`, `exam_approved`, and `exam_rejected` in addition to `exam_created`, `updated`, `archived`, `status_changed`, `questions_replaced`, `attempt_started`, `attempt_submitted`, `attempt_reset`, `results_published`, and `results_unpublished`. Audit details contain IDs, counts, or status only; they never contain question text, answers, or personal data.

## Prime paper connectors

Each Academy Profile receives a permanent, randomly generated 12-character `academyCode` when its database is migrated. The code identifies that academy and is not an authentication secret. For Prime onboarding, an academy admin separately generates a one-time enrollment code; it expires after 30 minutes and contains no persistent connector token. The Prime portal stores connector URLs and encrypts connector tokens at rest with `CONNECTOR_ENCRYPTION_KEY` (AES-GCM). Configure a random 32-character-or-longer `ACADEMY_CONNECTOR_TOKEN` on each academy Worker. Deployed connector URLs are restricted to HTTPS subdomains of `primesolutions.app`; local development permits only `http://localhost:5173` when `APP_ENV` is `local`. Redirects are rejected.

| Method and path | Access | Notes |
| --- | --- | --- |
| `GET /connector/batches` | Academy connector bearer token | Returns non-archived batch IDs and names. |
| `POST /connector/exams` | Academy connector bearer token | Receives a paper and creates a hidden Draft approval request. `externalId` makes retries idempotent; reusing it for different paper content returns 409. |
| `GET /connector/exams/:externalId` | Academy connector bearer token | Returns `Pending`, `Approved`, or `Rejected` for Prime status synchronization. |
| `POST /connector/invitations` | Academy admin session | Issues a single-use code for the academy's `APP_ORIGIN`; code expires after 30 minutes and returns `academyCode` for reference. |
| `POST /connector/enroll` | One-time enrollment code | Server-to-server claim; returns the academy name and connector token to the Prime Worker once. Browser-origin requests are rejected. |
| `GET /prime/academies` | Prime account | Lists registered academies. |
| `POST /prime/academies/connect` | Prime account | Accepts `{ "code" }`, claims the enrollment code, fetches the academy name, and stores the connector token encrypted. |
| `POST /prime/academies` | Prime account | Legacy direct registration endpoint for operator provisioning; the UI uses the one-time code flow. |
| `GET /prime/academies/:id/batches` | Prime account | Fetches the target academy's current batch list over the authenticated connector. |
| `GET /prime/exams` | Prime account | Lists the latest 100 sent papers and approval states. |
| `POST /prime/exams` | Prime account | Sends a paper and its questions/batches to the selected academy for approval. |
| `POST /prime/exams/:id/send` | Prime account | Retries a paper whose initial transfer failed. Retries reuse the same external ID. |
| `POST /prime/exams/:id/sync` | Prime account | Refreshes an academy's decision state. |

Exam connector requests use `Authorization: Bearer <token>` and do not use academy session cookies. Enrollment codes are single-use, short-lived, and exchanged directly between the Prime and Academy Workers; the persistent token is encrypted before it is saved in Prime D1. The permanent academy code is only an identifier and cannot be used to connect without a valid enrollment code. Transferred papers remain Draft and invisible to students until an academy admin or a teacher assigned to every selected batch approves them. The academy database retains its existing users and student records; the Prime database stores only paper content, connector settings, and transfer status.

## Read scopes and deletion

- Admins can read and manage all records.
- Teachers read assigned batches, students in those batches, their own trainer DTO, timetable entries for their assigned batches or themselves, and published global or assigned-batch notices. They can read courses and facilities, and create Published notices only for their assigned batches.
- Students read their own student record, batch and timetable, published global or own-batch notices, courses and facilities. Their trainer response contains only `name` and `specialization`.
- Out-of-scope detail reads return `404 NOT_FOUND`.
- Courses, trainers, batches, and students are archived by `DELETE` and restored through the matching `POST /:id/restore` endpoint. A batch cannot be archived while active students remain; a trainer cannot be archived while assigned to an active batch; a course cannot be archived while active batches or students use it.
- Archiving a student or trainer disables the linked user and deletes their sessions. Restore re-enables that user.
- Notices, facilities, and timetable entries are hard-deleted.

## Audit

Successful create, update, archive, restore, delete, and linked-password reset operations append an audit row. Audit details contain changed field names only; they never contain passwords or password hashes.

Worker request logs are one-line JSON with `requestId`, method, pathname (never query parameters), status, duration in milliseconds, and authenticated `userId` or `null`. A 500 log additionally contains the error name and message; responses do not expose stack traces. Request bodies, cookies, credentials, and tokens are not logged.
