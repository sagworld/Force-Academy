import { apiClient } from "../../../services/apiClient.js";
import { feeMapper } from "../mappers/feeMapper.js";
import { getFeeOverview } from "./paymentService.js";

export const USE_MOCK = false;

export async function getStudentFeeAmounts(user) {
  return getStudentFeeAmountsForUser(user);
}

export async function getStudentFeeAmountsForUser(user) {
  if (!user) return {};
  if (user.role === "admin") {
    const overview = await getFeeOverview({ page: 1, pageSize: 100 });
    return Object.fromEntries(overview.data.map((student) => [student.studentId, student.total]));
  }
  if (user.role !== "student" || !user.studentId) return {};
  const response = await apiClient.get(`fees/plans/${encodeURIComponent(user.studentId)}`);
  const plan = feeMapper.planFromApi(response.data);
  return plan.total === null ? {} : { [user.studentId]: plan.total };
}

export async function getStudentFeePlan(studentId) {
  const response = await apiClient.get(`fees/plans/${encodeURIComponent(studentId)}`);
  return feeMapper.planFromApi(response.data);
}

export async function setStudentFee(studentId, amount) {
  const response = await apiClient.put(
    `fees/plans/${encodeURIComponent(studentId)}`,
    feeMapper.planToApi(amount),
  );
  return feeMapper.planFromApi(response.data);
}

export async function saveItemizedStudentFeePlan(studentId, plan) {
  const response = await apiClient.put(
    `fees/plans/${encodeURIComponent(studentId)}/itemized`,
    feeMapper.itemizedPlanToApi(plan),
  );
  return feeMapper.planFromApi(response.data);
}

export async function getFeeSettings() {
  const response = await apiClient.get("fees/settings");
  return feeMapper.feeSettingsFromApi(response.data);
}

export async function setFeeSettings(settings) {
  const response = await apiClient.put("fees/settings", feeMapper.feeSettingsToApi(settings));
  return feeMapper.feeSettingsFromApi(response.data);
}

export async function getMonthlyFeePreview(month) {
  const response = await apiClient.get(`fees/monthly/preview?month=${encodeURIComponent(month)}`);
  return feeMapper.monthlyPreviewFromApi(response.data);
}

export async function generateMonthlyFees(month) {
  const response = await apiClient.post("fees/monthly/generate", { month });
  return feeMapper.monthlyPreviewFromApi(response.data);
}

export const feeSettingsService = {
  getStudentFeeAmounts,
  getStudentFeeAmountsForUser,
  getStudentFeePlan,
  setStudentFee,
  saveItemizedStudentFeePlan,
  getFeeSettings,
  setFeeSettings,
  getMonthlyFeePreview,
  generateMonthlyFees,
};
