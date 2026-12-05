import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { readData, updateStoredData } from "../../../shared/storage/index.js";
import {
  makeReceiptNumber, parseFeeAmount, paymentBelongsToStudent,
} from "../../../shared/utils/fees.js";
import { findStudentForUser, recordBelongsToStudent } from "../../../shared/utils/identity.js";

function selectPaymentsForUser(user, data) {
  const payments = Array.isArray(data.payments) ? data.payments : [];
  if (user?.role === "student") {
    const student = findStudentForUser(data.students || [], user);
    return payments.filter((payment) => recordBelongsToStudent(payment, student));
  }
  return user?.role === "admin" ? payments : [];
}

export const paymentService = createCollectionService("payments", selectPaymentsForUser);
export function getPaymentsForUser(user) {
  return paymentService.getForUserSync(user);
}
export const getPayments = paymentService.getAll;
export const getPaymentById = paymentService.getById;
export const createPayment = paymentService.create;
export const updatePayment = paymentService.update;
export const deletePayment = paymentService.remove;

export async function savePaymentRecord(record, existingId) {
  let receipt;
  updateStoredData((data) => {
    const currentPayments = data.payments || [];
    if (existingId && !currentPayments.some((payment) => payment.id === existingId)) {
      throw new Error(`Payment not found: ${existingId}`);
    }
    const student = (data.students || []).find((item) =>
      record.studentId ? item.id === record.studentId : item.name === record.name,
    );
    const paidBefore = currentPayments
      .filter((payment) => payment.id !== existingId
        && payment.status?.toLowerCase() === "paid"
        && (!student || paymentBelongsToStudent(payment, student)))
      .reduce((sum, payment) => sum + parseFeeAmount(payment.amount), 0);
    const configuredTotal = student ? data.studentFees?.[student.id] : null;
    const total = configuredTotal === "" || configuredTotal === undefined || configuredTotal === null
      ? null
      : parseFeeAmount(configuredTotal);
    const pendingFees = total === null
      ? null
      : Math.max(0, total - paidBefore - parseFeeAmount(record.amount));
    const savedRecord = {
      ...record,
      id: existingId || record.id || `payments-${Date.now()}`,
    };
    const finalizedRecord = savedRecord.status?.toLowerCase() === "paid"
      ? {
        ...savedRecord,
        receiptNumber: savedRecord.receiptNumber || makeReceiptNumber(currentPayments, savedRecord.date),
        pendingFees,
      }
      : savedRecord;
    receipt = { payment: finalizedRecord, student, pendingFees };
    return {
      ...data,
      payments: existingId
        ? currentPayments.map((item) => item.id === existingId ? finalizedRecord : item)
        : [finalizedRecord, ...currentPayments],
    };
  });
  return receipt;
}

export function getPaymentReceiptData(payment) {
  const data = readData();
  const student = (data.students || []).find((item) => paymentBelongsToStudent(payment, item));
  const fee = student ? data.studentFees?.[student.id] : null;
  const paid = (data.payments || [])
    .filter((item) => item.status?.toLowerCase() === "paid"
      && paymentBelongsToStudent(item, student || { id: "", name: payment.name }))
    .reduce((sum, item) => sum + parseFeeAmount(item.amount), 0);
  const pending = Object.prototype.hasOwnProperty.call(payment, "pendingFees")
    ? payment.pendingFees
    : fee === "" || fee === undefined || fee === null
      ? null
      : Math.max(0, parseFeeAmount(fee) - paid);
  return { student, pending };
}
