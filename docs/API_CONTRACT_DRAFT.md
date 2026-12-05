# API contract draft

This is inferred from current service calls and mappers, not a deployed backend specification. Collection requests use the configured `VITE_API_BASE_URL`, JSON by default, and `Authorization: Bearer <token>` when a token exists. Role authorization must be enforced by the server.

## Shared collection contract

List calls accept `search`, `filter`, `filters` (serialized JSON), `page`, `pageSize`, `sortBy`, `sortDirection`, and `includeSummary` query parameters when supplied. A successful list response can be an array or `{data: [], total, page, pageSize, unfilteredData, summary}`. The current client normalizes `data`/`items` arrays and maps each DTO. By-ID reads return an object (or `{data: object}`); create/update return the saved object (or `{data: object}`). Delete expects success/204. Errors normalize to `{status, code, message, details}` in `ApiError`.

| Feature | Method and path | Request / response / access |
|---|---|---|
| Auth | `POST /auth/login` | Body `{role, username, password}`; response should contain `{user, token}`. Public. |
| Auth | `POST /auth/change-password` | Body `{role, username, currentPassword, nextPassword}`; return success. Authenticated owner/admin policy to define. |
| Dashboard | `GET /dashboard` | Response dashboard DTO; admin/teacher/student scope based on token. Current mock dashboard composes feature reads instead. |
| Notices | `GET /notices[?query]`, `GET /notices/:id`, `POST /notices`, `PUT /notices/:id`, `DELETE /notices/:id` | Notice DTO; reads for signed-in roles, writes admin-only. Student list must return published notices. |
| Academy profile | `GET /academy-profile[?query]`, `GET /academy-profile/:id`, `POST /academy-profile`, `PUT /academy-profile/:id`, `DELETE /academy-profile/:id` | Profile DTO; public login branding read, admin writes. |
| Students | `GET /students[?query]`, `GET /students/:id`, `POST /students`, `PUT /students/:id`, `DELETE /students/:id` | Student DTO; admins all, teachers assigned batches, students only self. |
| Admissions | `GET /admissions[?query]`, `GET /admissions/:id`, `POST /admissions`, `PUT /admissions/:id`, `DELETE /admissions/:id` | Admission DTO; admin only. Approval is frontend workflow today and must become an atomic backend operation. |
| Batches | `GET /batches[?query]`, `GET /batches/:id`, `POST /batches`, `PUT /batches/:id`, `DELETE /batches/:id` | Batch DTO; admin all, teacher assigned, student enrolled. |
| Attendance | `GET /attendance[?query]`, `GET /attendance/:id`, `POST /attendance`, `PUT /attendance/:id`, `DELETE /attendance/:id` | Attendance DTO; admin all, teacher assigned batches, student self. |
| Attendance batch save | `POST /attendance/records` | Body `{date, markedRecords, scopedStudentIds}`; return saved entries. Admin/assigned teacher. Enforce one record per student/date. |
| Ground facilities | `GET /grounds[?query]`, `GET /grounds/:id`, `POST /grounds`, `PUT /grounds/:id`, `DELETE /grounds/:id` | Facility DTO; admin writes, signed-in roles read. |
| Ground logs | `GET /ground-management/logs[?query]`, `GET /ground-management/logs/:id`, `POST /ground-management/logs`, `PUT /ground-management/logs/:id`, `DELETE /ground-management/logs/:id` | Log DTO; admin all, teacher assigned batches, student self. Current custom save posts to collection path. |
| Ground targets | `GET /ground-management/targets`, `PUT /ground-management/targets` | Target object; authenticated read, admin/teacher writes (confirm policy). |
| Fees | `GET /fees/settings/student-fees`, `PUT /fees/settings/student-fees/:studentId` | Fee map or body `{amount}`; admin all, student self only. |
| Payment QR | `GET /fees/settings/qr-code`, `PUT /fees/settings/qr-code` | QR string / body `{feeQrCode}`; signed-in read, admin write. |
| Payments | `GET /fees/payments[?query]`, `GET /fees/payments/:id`, `POST /fees/payments`, `PUT /fees/payments/:id`, `DELETE /fees/payments/:id` | Payment DTO; admin all, student self. |
| Payment workflow | `POST /fees/payments/save` | Body `{record, existingId}`; response `{payment, student, pendingFees}`; admin-only. Must atomically calculate balance and receipt number. |
| Receipt | `GET /fees/payments/:id/receipt` | Receipt detail `{student, pending}` or PDF (format to decide); admin or owning student only. |
| Timetable | `GET /timetable[?query]`, `GET /timetable/:id`, `POST /timetable`, `PUT /timetable/:id`, `DELETE /timetable/:id` | Timetable DTO; admin writes, others scoped reads. |
| Trainers | `GET /trainers[?query]`, `GET /trainers/:id`, `POST /trainers`, `PUT /trainers/:id`, `DELETE /trainers/:id` | Trainer DTO; admin all, teacher self, student assigned trainer. |
| Notes | `GET /notes[?query]`, `GET /notes/:id`, `POST /notes`, `PUT /notes/:id`, `DELETE /notes/:id` | Note metadata DTO; student list published notes with attachments only; admin/teacher manage. |
| Note attachment | `GET /notes/:id/attachment`, `POST /notes/:id/attachment`, `DELETE /notes/:id/attachment` | GET binary; POST multipart `file`; students can read attachments only for published notes in their scoped list; admin/teacher access must be authorized. |
| Note publication | `PATCH /notes/:id/publication` | Body `{published: boolean}`; admin/teacher only. |
| Examinations | `GET /examinations[?query]`, `GET /examinations/:id`, `POST /examinations`, `PUT /examinations/:id`, `DELETE /examinations/:id` | Examination DTO; admin/teacher manage; students only eligible scheduled/completed exams and safe question payload. |
| Results | `GET /results[?query]`, `GET /results/:id`, `POST /results`, `PUT /results/:id`, `DELETE /results/:id` | Result DTO; admin/teacher manage, student self. |

`PUT` is the current generic update verb. The server may choose `PATCH`, but the client and contract must be updated together. `filters` is currently JSON-encoded; a stable query convention should be agreed before backend implementation.
