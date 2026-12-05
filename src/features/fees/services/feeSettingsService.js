import { readData, updateStoredData } from "../../../shared/storage/index.js";

export async function getStudentFeeAmounts() {
  return readData().studentFees || {};
}

export async function setStudentFee(studentId, amount) {
  let updated;
  updateStoredData((data) => {
    updated = { ...(data.studentFees || {}), [studentId]: amount };
    return { ...data, studentFees: updated };
  });
  return updated[studentId];
}

export async function getFeeQrCode() {
  return readData().feeQrCode || "";
}

export async function setFeeQrCode(feeQrCode) {
  updateStoredData((data) => ({ ...data, feeQrCode }));
  return feeQrCode;
}
