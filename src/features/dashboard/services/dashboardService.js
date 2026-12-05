import { getAdmissions } from "../../admissions/index.js";
import { getAttendance } from "../../attendance/index.js";
import { getBatches } from "../../batches/index.js";
import { getStudentFeeAmounts, getFeeQrCode, getPayments } from "../../fees/index.js";
import { getGroundLogs, getGroundTargets } from "../../ground-management/index.js";
import { getNotices } from "../../notices/index.js";
import { getNotes } from "../../notes/index.js";
import { getExaminations } from "../../examinations/index.js";
import { getResults } from "../../results/index.js";
import { getStudents } from "../../students/index.js";
import { getTimetables } from "../../timetable/index.js";
import { getTrainers } from "../../trainers/index.js";
import { getAcademyProfiles } from "../../academy-profile/index.js";

export async function getDashboardData() {
  const [
    admissions, attendance, batches, feeQrCode, groundLogs, groundTargets,
    notices, notes, examinations, payments, profile, results, students,
    studentFees, timetable, trainers,
  ] = await Promise.all([
    getAdmissions(), getAttendance(), getBatches(), getFeeQrCode(),
    getGroundLogs(), getGroundTargets(), getNotices(), getNotes(),
    getExaminations(), getPayments(), getAcademyProfiles(), getResults(),
    getStudents(), getStudentFeeAmounts(), getTimetables(), getTrainers(),
  ]);
  return {
    admissions, attendance, batches, feeQrCode, groundLogs, groundTargets,
    notices, notes, examinations, payments, profile, results, students,
    studentFees, timetable, trainers,
  };
}
