# Academy API

Base URL: `/api/v1`. Requests that change data must include the exact configured `Origin`. The API is same-origin and does not enable CORS.

## Conventions

- Successful single-resource responses use `{ "data": {} }`. Lists use `{ "data": [], "meta": { "total": 0, "page": 1, "pageSize": 20 } }`.
- Creates return `201`; deletes return `204` with no body.
- Errors use `{ "code": "...", "message": "...", "details"?: {}, "requestId": "..." }`.
- List pagination defaults to `page=1&pageSize=20`; `pageSize` is capped at 100. `search` searches the resource's text fields. `sort` accepts only resource-specific `field:asc` or `field:desc` values.
- Resource list filters are limited to the supported fields described below. `includeArchived=true` is admin-only. Archived records are omitted by default.
- Request bodies reject unknown fields, trim strings, and enforce field length limits. `PUT` accepts a non-empty partial object.
- IDs are server-generated prefixed ULIDs. Timestamps are UTC ISO strings.
- All seven resources require a signed-in user to read. Only admins may create, update, delete, restore, or reset linked passwords.

## Authentication and academy profile

| Method and path | Access | Notes |
| --- | --- | --- |
| `POST /auth/login` | Public | `{ "identifier": "admin@example.test", "password": "..." }`; sets the host-only `__Host-vasid` session cookie. |
| `POST /auth/logout` | Signed in | Deletes the current session. |
| `GET /auth/me` | Signed in | Returns the authenticated user and password-change state. |
| `POST /auth/change-password` | Signed in | `{ "currentPassword": "...", "newPassword": "..." }`. |
| `POST /users/:id/reset-password` | Admin | Returns a one-time temporary password. Linked student/trainer reset endpoints return `{ "data": { "loginId": "...", "temporaryPassword": "..." } }`. |
| `GET /public/branding` | Public | Returns only the academy name and subtitle. |
| `GET /academy-profile` | Signed in | Returns the academy profile. |
| `PUT /academy-profile` | Admin | Updates editable profile fields; logo and QR identifiers are not editable. |

`/auth/*` responses are marked `Cache-Control: no-store`. Passwords and password hashes are never included in audit details.

## Master data

| Resource | Collection methods | Editable fields | List filters and sort fields |
| --- | --- | --- | --- |
| Admissions | `GET, POST /admissions`; `GET, PUT, DELETE /admissions/:id`; `POST /admissions/:id/approve` | `name`, `phone`, `email`, `parentPhone`, `courseId`, `batchId`, `courseFeePaise`, `status`, `appliedOn` | Admin only. Filter: `status`. Sort: `code`, `name`, `status`, `appliedOn`, `createdAt`, `updatedAt`, `courseName`. |
| Courses | `GET, POST /courses`; `GET, PUT, DELETE /courses/:id`; `POST /courses/:id/restore` | `name`, `defaultFeePaise`, `status` | Filter: `status`. Sort: `name`, `status`, `createdAt`. |
| Trainers | `GET, POST /trainers`; `GET, PUT, DELETE /trainers/:id`; `POST /trainers/:id/restore`; `POST /trainers/:id/reset-password` | `name`, `email`, `phone`, `specialization`, `roleTitle`, `status`, `color`; create also requires `loginId` | Filter: `status`. Sort: `name`, `status`, `specialization`, `createdAt`. |
| Batches | `GET, POST /batches`; `GET, PUT, DELETE /batches/:id`; `POST /batches/:id/restore` | `name`, `courseId`, `trainerId`, `scheduleText`, `status`, `feePaise` | Filters: `status`, `courseId`, `trainerId`. Sort: `name`, `status`, `courseName`, `createdAt`. |
| Students | `GET, POST /students`; `GET, PUT, DELETE /students/:id`; `POST /students/:id/restore`; `POST /students/:id/reset-password` | `name`, `email`, `phone`, `parentPhone`, `courseId`, `batchId`, `status`, `joinedOn` | Filters: `status`, `courseId`, `batchId`. Sort: `name`, `prn`, `status`, `joinedOn`, `createdAt`. |
| Notices | `GET, POST /notices`; `GET, PUT, DELETE /notices/:id` | `title`, `description`, `audienceType`, `batchId`, `status`, `publishedOn` | Filters: `status`, `audienceType`, `batchId`. Sort: `title`, `status`, `publishedOn`, `createdAt`. |
| Facilities | `GET, POST /facilities`; `GET, PUT, DELETE /facilities/:id` | `name`, `type`, `scheduleText`, `capacity`, `status` | Filters: `status`, `type`. Sort: `name`, `type`, `status`, `createdAt`. |
| Timetable | `GET, POST /timetable`; `GET, PUT, DELETE /timetable/:id` | `title`, `activityType`, `batchId`, `trainerId`, `dayOfWeek`, `startTime`, `endTime`, `location`, `status` | Filters: `status`, `batchId`, `trainerId`, `dayOfWeek`. Sort: `title`, `dayOfWeek`, `startTime`, `status`, `createdAt`. |

`courseId`, `batchId`, and `trainerId` reference existing non-archived records. Prices are integer paise. Student PRNs are generated as `SCA` plus at least four digits; do not send a PRN in the request. New student and trainer responses include their one-time credentials:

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

`POST /admissions/:id/approve` creates a new student and linked login; it never merges or updates a possible duplicate. If a non-archived student has the same normalized name and phone, the API returns `409 CONFLICT` with `details.possibleDuplicateStudentId`. An admin may explicitly continue with `POST /admissions/:id/approve?force=true`. Approval returns the student's one-time credentials only on creation:

```json
{
  "data": {
    "student": { "id": "stu_01J...", "prn": "SCA0001", "name": "Aarav Sharma" },
    "credentials": { "loginId": "SCA0001", "temporaryPassword": "..." }
  }
}
```

Re-approving an application with an existing `studentId` is idempotent and returns `credentials: null`. A positive application fee creates the student's initial `fee_plans` row; fee payments remain part of the later fees API.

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

## Read scopes and deletion

- Admins can read and manage all records.
- Teachers read assigned batches, students in those batches, their own trainer DTO, timetable entries for their assigned batches or themselves, and published global or assigned-batch notices. They can read courses and facilities.
- Students read their own student record, batch and timetable, published global or own-batch notices, courses and facilities. Their trainer response contains only `name` and `specialization`.
- Out-of-scope detail reads return `404 NOT_FOUND`.
- Courses, trainers, batches, and students are archived by `DELETE` and restored through the matching `POST /:id/restore` endpoint. A batch cannot be archived while active students remain; a trainer cannot be archived while assigned to an active batch; a course cannot be archived while active batches or students use it.
- Archiving a student or trainer disables the linked user and deletes their sessions. Restore re-enables that user.
- Notices, facilities, and timetable entries are hard-deleted.

## Audit

Successful create, update, archive, restore, delete, and linked-password reset operations append an audit row. Audit details contain changed field names only; they never contain passwords or password hashes.
