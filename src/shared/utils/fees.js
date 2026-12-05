import { localDateKey } from "./date.js";
export function parseFeeAmount(value) {
  const amount = Number(String(value ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(amount) ? amount : 0;
}

export function formatFeeAmount(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

export function paymentBelongsToStudent(payment, student) {
  return payment.studentId
    ? payment.studentId === student.id
    : payment.name?.trim().toLowerCase() === student.name.trim().toLowerCase();
}

export function makeReceiptNumber(payments, paymentDate) {
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(paymentDate || ""))
    ? paymentDate
    : localDateKey(new Date());
  const prefix = `VA-${dateKey.slice(0, 4)}${dateKey.slice(5, 7)}-`;
  const lastNumber = payments.reduce((highest, payment) => {
    const match = String(payment.receiptNumber || "").match(/^VA-\d{6}-(\d+)$/);
    return match && String(payment.receiptNumber).startsWith(prefix)
      ? Math.max(highest, Number(match[1]))
      : highest;
  }, 0);
  return `${prefix}${String(lastNumber + 1).padStart(4, "0")}`;
}

export function displayPaymentDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))
    ? new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : String(value || "—");
}

export async function downloadFeeReceipt(payment, student, academyName, pendingFees) {
  if (!payment.receiptNumber) throw new Error("Receipt number is missing.");
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const pageWidth = pdf.internal.pageSize.getWidth();
  pdf.setFillColor(38, 99, 68);
  pdf.rect(0, 0, pageWidth, 43, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(academyName, 16, 20, { maxWidth: pageWidth - 32 });
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "normal");
  pdf.text("FEE PAYMENT RECEIPT", 16, 32);
  pdf.text(payment.receiptNumber, pageWidth - 16, 32, { align: "right" });
  pdf.setTextColor(39, 51, 43);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Received from", 16, 59);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(student?.name || payment.name || "Student", 16, 68);
  if (student?.id) pdf.text(`Student ID: ${student.id}`, 16, 76);
  pdf.text(`Payment date: ${displayPaymentDate(payment.date)}`, pageWidth - 16, 68, { align: "right" });
  pdf.setDrawColor(225, 232, 226);
  pdf.line(16, 88, pageWidth - 16, 88);
  pdf.setFont("helvetica", "bold");
  pdf.text("Description", 16, 101);
  pdf.text("Amount paid", pageWidth - 16, 101, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.text(pdf.splitTextToSize(String(payment.description || "Fee payment"), pageWidth - 80), 16, 111);
  pdf.text(`INR ${parseFeeAmount(payment.amount).toLocaleString("en-IN")}`, pageWidth - 16, 111, { align: "right" });
  pdf.line(16, 130, pageWidth - 16, 130);
  pdf.setFont("helvetica", "bold");
  pdf.text("Pending fees after this payment", 16, 145);
  pdf.text(pendingFees == null ? "Not set" : `INR ${pendingFees.toLocaleString("en-IN")}`, pageWidth - 16, 145, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(116, 128, 119);
  pdf.text("This is a computer-generated receipt.", 16, 170);
  pdf.save(`${payment.receiptNumber}.pdf`);
}
