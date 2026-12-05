import { readData, updateStoredData } from "../../../shared/storage/index.js";
import { getDataSnapshot, subscribeToData } from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { feeMapper } from "../mappers/feeMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

export const USE_MOCK = true;

export async function getStudentFeeAmounts() {
  if (!USE_MOCK) return apiClient.get("fees/settings/student-fees");
  await mockDelay();
  return feeMapper.fromStored({ ...(readData().studentFees || {}) });
}

export async function getStudentFeeAmountsForUser(user) {
  if (!USE_MOCK) return apiClient.get("fees/settings/student-fees");
  await mockDelay();
  const data = readData();
  const fees = feeMapper.fromStored({ ...(data.studentFees || {}) });
  if (user?.role === "admin") return fees;
  const student = findStudentForUser(data.students || [], user);
  return student && Object.prototype.hasOwnProperty.call(fees, student.id)
    ? { [student.id]: fees[student.id] }
    : {};
}

export async function setStudentFee(studentId, amount) {
  if (!USE_MOCK) {
    return apiClient.put(`fees/settings/student-fees/${encodeURIComponent(studentId)}`, { amount });
  }
  await mockDelay();
  let updated;
  updateStoredData((data) => {
    updated = { ...(data.studentFees || {}), [studentId]: amount };
    return { ...data, studentFees: updated };
  });
  return updated[studentId];
}

export async function getFeeQrCode() {
  if (!USE_MOCK) return apiClient.get("fees/settings/qr-code");
  await mockDelay();
  return feeMapper.fromStored({ feeQrCode: readData().feeQrCode || "" }).feeQrCode;
}

export async function getFeeQrCodeForUser(user) {
  if (!USE_MOCK) return user ? apiClient.get("fees/settings/qr-code") : "";
  await mockDelay();
  return user ? feeMapper.fromStored({ feeQrCode: readData().feeQrCode || "" }).feeQrCode : "";
}

export async function setFeeQrCode(feeQrCode) {
  if (!USE_MOCK) return apiClient.put("fees/settings/qr-code", { feeQrCode });
  await mockDelay();
  updateStoredData((data) => ({ ...data, feeQrCode }));
  return feeQrCode;
}

export const feeSettingsService = {
  getStudentFeeAmounts,
  getStudentFeeAmountsForUser,
  getFeeQrCode,
  getFeeQrCodeForUser,
  setStudentFee,
  setFeeQrCode,
  subscribe: subscribeToData,
  getSnapshot: getDataSnapshot,
};
