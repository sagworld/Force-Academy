import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { readData, updateStoredData } from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import {
  makeReceiptNumber, parseFeeAmount, paymentBelongsToStudent,
} from "../../../shared/utils/fees.js";
import { findStudentForUser, recordBelongsToStudent } from "../../../shared/utils/identity.js";
import { feeMapper } from "../mappers/feeMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

export const USE_MOCK = true;

function selectPaymentsForUser(user, data) {
  const payments = Array.isArray(data.payments) ? data.payments : [];
  if (user?.role === "student") {
    const student = findStudentForUser(data.students || [], user);
    if (!student) {
      const username = String(user.name || "").trim().toLowerCase();
      return payments.filter((payment) =>
        String(payment.name || "").trim().toLowerCase() === username);
    }
    return payments.filter((payment) => recordBelongsToStudent(payment, student));
  }
  return user?.role === "admin" ? payments : [];
}

export const paymentService = createCollectionService("payments", selectPaymentsForUser, {
  mapper: feeMapper,
  useMock: USE_MOCK,
  endpoint: "fees/payments",
});
export async function getPaymentsForUser(user) {
  return paymentService.getForUser(user);
}
export async function getPayments(user) {
  return paymentService.getAll(user);
}
export async function getPaymentById(id, options) {
  return paymentService.getById(id, options);
}
export async function createPayment(record) {
  return paymentService.create(record);
}
export async function updatePayment(id, record) {
  return paymentService.update(id, record);
}
export async function deletePayment(id) {
  return paymentService.remove(id);
}

export async function savePaymentRecord(record, existingId) {
  if (!USE_MOCK) {
    return apiClient.post("fees/payments/save", { record, existingId });
  }
  await mockDelay();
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
    const finalizedRecord = feeMapper.toStored(savedRecord.status?.toLowerCase() === "paid"
      ? {
        ...savedRecord,
        receiptNumber: savedRecord.receiptNumber || makeReceiptNumber(currentPayments, savedRecord.date),
        pendingFees,
      }
      : savedRecord);
    receipt = { payment: feeMapper.fromStored(finalizedRecord), student, pendingFees };
    return {
      ...data,
      payments: existingId
        ? currentPayments.map((item) => item.id === existingId ? finalizedRecord : item)
        : [finalizedRecord, ...currentPayments],
    };
  });
  return receipt;
}

export async function getPaymentReceiptData(payment, user) {
  if (!user) throw new Error("A signed-in user is required to read a payment receipt.");
  const authorizedPayment = await getPaymentById(payment.id, { user });
  if (!authorizedPayment) throw new Error(`Payment not found: ${payment.id}`);
  if (!USE_MOCK) {
    return apiClient.get(`fees/payments/${encodeURIComponent(authorizedPayment.id)}/receipt`);
  }
  await mockDelay();
  const data = readData();
  const student = (data.students || []).find((item) => paymentBelongsToStudent(authorizedPayment, item));
  const fee = student ? data.studentFees?.[student.id] : null;
  const paid = (data.payments || [])
    .filter((item) => item.status?.toLowerCase() === "paid"
      && paymentBelongsToStudent(item, student || { id: "", name: authorizedPayment.name }))
    .reduce((sum, item) => sum + parseFeeAmount(item.amount), 0);
  const pending = Object.prototype.hasOwnProperty.call(authorizedPayment, "pendingFees")
    ? authorizedPayment.pendingFees
    : fee === "" || fee === undefined || fee === null
      ? null
      : Math.max(0, parseFeeAmount(fee) - paid);
  return { student, pending };
}
