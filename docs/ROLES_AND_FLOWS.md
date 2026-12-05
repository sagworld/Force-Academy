# Roles and flows

The matrix reflects current route guards, `rolePages`, `roleWritePages`, and mock service selectors. It describes frontend behavior, not a security boundary.

| Feature | Admin | Teacher | Student |
|---|---|---|---|
| Dashboard | View all/admin metrics | View assigned-batch dashboard | View own dashboard |
| Notices | Create/read/update/delete | Read published | Read published |
| Academy profile | Manage | No route | Public branding on login |
| Students | Manage all | Read assigned batch | Read own in student dashboard |
| Admissions | Manage/approve | No route | No route |
| Batches | Manage all | Read assigned | Read own batch |
| Attendance | Mark/read all | Mark/read assigned | Read own |
| Ground | Manage/read all | Manage/read assigned | Read own |
| Fees | Manage settings/payments | No route | Read own payments/QR/fee |
| Timetable | Manage all | Read assigned | Read own batch |
| Trainers | Manage all | Read own | Read assigned trainer |
| Notes | Manage/publish | Manage/publish | Read published |
| Examinations | Manage | Manage | Read eligible, run client exam |
| Results | Manage all | Manage assigned | Read own |

## Key flows

### Admission -> approval -> student + PRN + fee

1. Admin saves an application. The client generates a PRN from applicant data and current student/admission records.
2. Approval retrieves the application, generates/retains a PRN, finds an existing matching student by PRN or normalized name + phone, then creates/updates that student.
3. If `courseFee` is a positive finite number, the student fee map is updated.
4. The admission is removed after student/fee writes. These are separate client operations, not transactional.
5. Saving a non-approved admission removes matching students. This is surprising behavior and needs backend confirmation.

### Fee payment -> receipt

1. Admin enters a payment record; service finds the matching student and totals prior Paid payments.
2. For a Paid payment, the service assigns the next client receipt number and computes pending fee as `max(0, configured total - previous paid - this amount)`.
3. The payment is saved, then a client-generated PDF receipt is downloaded.
4. Without a configured total, pending is `null` and the receipt says “Not set.” Receipt numbering can race across concurrent clients.

### Attendance marking

1. Admin/teacher selects date, course/batch/trainer scope, then marks students Present/Late/Absent.
2. Save replaces records for that date and scoped student IDs, then appends the changed records.
3. Backend should validate the authorized batch and enforce one record per student per date.

### Examination -> attempt -> result

1. Admin/teacher creates an exam and may attach question material or enter question/options/answer data.
2. Student can run a question set when present. Answers are compared in the browser; `correctCount = number of selected answers equal to answer key`.
3. Two `visibilitychange` events while the tab is hidden auto-submit. Displayed duration is not enforced by a timer.
4. The runner does not submit/persist the attempt or calculate result ranking. Result records are separately stored display strings. Backend must define authoritative attempt, grade, and ranking workflows.

### Ground log and targets

1. Admin/teacher creates one log per student/date with run times, shot-put distances, other activities, and notes.
2. Saving replaces any log with the same `studentId` and date.
3. Global target fields are optional maximum run times and minimum shot-put distance. UI reports performance against configured targets; no server-side target evaluation is present.

## Computed values found

- Student attendance rate: `round(Present rows / all attendance rows * 100)`; no records displays `—`.
- Attendance monthly cards count Present, Absent, and Leave rows within the current month and visible scope.
- Fee balance: `max(0, configured total - prior Paid sum - current amount)`; missing configured total yields `null`.
- Student fee view balance: `max(0, configured total - sum of own Paid payments)`; no configured total displays `—`.
- Receipt sequence: largest same-month `VA-YYYYMM-####` plus one.
- Exam local score: correct answers / questions; tab-switch count >= 2 auto-submits. No duration formula is enforced.
- Ground run average is the mean of positive run times per distance; best/worst are minimum/maximum. Shot-put average/best/worst are mean/minimum/maximum of positive throw distances. For a batch/date comparison, the baseline is the configured target when set, otherwise the mean of submitting students' averages. A run above its baseline or a shot-put below its baseline is flagged; missing entries show “No submission.”
- Teacher dashboard totals count assigned batches/students, today's schedules, and recent absences. Student training count is own log count; fee status is Overdue if any own payment is overdue, otherwise Paid if any payment exists, otherwise Not recorded; latest result is the first own result.
- Percentile, result status/rank, admin KPI cards, recent check-in times, and several banner counts are stored/demo labels rather than computed from authoritative records.
