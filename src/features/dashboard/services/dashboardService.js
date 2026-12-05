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
import { getDataSnapshot, subscribeToData } from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { dashboardMapper } from "../mappers/dashboardMapper.js";
import { dashboardMockData } from "../data/dashboardMockData.js";

export const USE_MOCK = true;

export async function getDashboardData(user) {
  if (!USE_MOCK) {
    const response = await apiClient.get("dashboard");
    return dashboardMapper.fromApi(response?.data ?? response);
  }
  const [
    admissions, attendance, batches, feeQrCode, groundLogs, groundTargets,
    notices, notes, examinations, payments, profile, results, students,
    studentFees, timetable, trainers,
  ] = await Promise.all([
    getAdmissionsForUser(user),
    getAttendanceForUser(user),
    getBatchesForUser(user),
    getFeeQrCodeForUser(user),
    getGroundLogsForUser(user),
    getGroundTargetsForUser(user),
    getNoticesForUser(user),
    getNotesForUser(user),
    getExaminationsForUser(user),
    getPaymentsForUser(user),
    getAcademyProfilesForUser(user),
    getResultsForUser(user),
    getStudentsForUser(user),
    getStudentFeeAmountsForUser(user),
    getTimetablesForUser(user),
    getTrainersForUser(user),
  ]);
  const recentCheckins = students.slice(0, 4).map((student, index) => ({
    student,
    batch: index < 2 ? "Alpha Morning" : "Bravo Evening",
    time: dashboardMockData.checkInTimes[index],
  }));
  return dashboardMapper.fromStored({
    admissions, attendance, batches, feeQrCode, groundLogs, groundTargets,
    notices, notes, examinations, payments, profile, results, students,
    studentFees, timetable, trainers,
    adminDashboard: { ...dashboardMockData, recentCheckins },
  });
}

export const dashboardService = {
  getDashboardData,
  subscribe: subscribeToData,
  getSnapshot: getDataSnapshot,
};
