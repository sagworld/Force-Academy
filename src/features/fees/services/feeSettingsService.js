import { readData, updateStoredData } from "../../../shared/storage/index.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";

export async function getStudentFeeAmounts() {
  return readData().studentFees || {};
}

export function getStudentFeeAmountsForUser(user) {
  const data = readData();
  const fees = data.studentFees || {};
  if (user?.role === "admin") return fees;
  const student = findStudentForUser(data.students || [], user);
  return student && Object.prototype.hasOwnProperty.call(fees, student.id)
    ? { [student.id]: fees[student.id] }
    : {};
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

export function getFeeQrCodeForUser(user) {
  return user ? readData().feeQrCode || "" : "";
}

export async function setFeeQrCode(feeQrCode) {
  updateStoredData((data) => ({ ...data, feeQrCode }));
  return feeQrCode;
}
