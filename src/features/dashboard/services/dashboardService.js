import { getAdmissionsForUser } from "../../admissions/index.js";
import { getAttendanceForUser } from "../../attendance/index.js";
import { getBatchesForUser } from "../../batches/index.js";
import { getStudentFeeAmountsForUser, getFeeQrCodeForUser, getPaymentsForUser } from "../../fees/index.js";
import { getGroundLogsForUser, getGroundTargetsForUser } from "../../ground-management/index.js";
import { getNoticesForUser } from "../../notices/index.js";
import { getNotesForUser } from "../../notes/index.js";
import { getExaminationsForUser } from "../../examinations/index.js";
import { getResultsForUser } from "../../results/index.js";
import { getStudentsForUser } from "../../students/index.js";
import { getTimetablesForUser } from "../../timetable/index.js";
import { getTrainersForUser } from "../../trainers/index.js";
import { getAcademyProfilesForUser } from "../../academy-profile/index.js";

export function getDashboardData(user) {
  const admissions = getAdmissionsForUser(user);
  const attendance = getAttendanceForUser(user);
  const batches = getBatchesForUser(user);
  const feeQrCode = getFeeQrCodeForUser(user);
  const groundLogs = getGroundLogsForUser(user);
  const groundTargets = getGroundTargetsForUser(user);
  const notices = getNoticesForUser(user);
  const notes = getNotesForUser(user);
  const examinations = getExaminationsForUser(user);
  const payments = getPaymentsForUser(user);
  const profile = getAcademyProfilesForUser(user);
  const results = getResultsForUser(user);
  const students = getStudentsForUser(user);
  const studentFees = getStudentFeeAmountsForUser(user);
  const timetable = getTimetablesForUser(user);
  const trainers = getTrainersForUser(user);
  return {
    admissions, attendance, batches, feeQrCode, groundLogs, groundTargets,
    notices, notes, examinations, payments, profile, results, students,
    studentFees, timetable, trainers,
  };
}
