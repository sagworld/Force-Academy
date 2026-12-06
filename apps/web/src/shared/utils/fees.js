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

export function displayPaymentDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))
    ? new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : String(value || "—");
}

export async function downloadFeeReceipt(receipt) {
  if (!receipt.receiptNo) throw new Error("Receipt number is missing.");
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const pageWidth = pdf.internal.pageSize.getWidth();
  const academy = receipt.academy;
  const student = receipt.student;
  const money = (value) => value == null
    ? "Not set"
    : Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  pdf.setFillColor(38, 99, 68);
  pdf.rect(0, 0, pageWidth, 43, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(academy?.name || "Academy", 16, 20, { maxWidth: pageWidth - 32 });
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "normal");
  pdf.text("FEE PAYMENT RECEIPT", 16, 32);
  pdf.text(receipt.receiptNo, pageWidth - 16, 32, { align: "right" });
  pdf.setTextColor(39, 51, 43);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Received from", 16, 59);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(student?.name || "Student", 16, 68);
  if (student?.prn) pdf.text(`PRN: ${student.prn}`, 16, 76);
  pdf.text(`Payment date: ${displayPaymentDate(receipt.paidOn)}`, pageWidth - 16, 68, { align: "right" });
  pdf.setDrawColor(225, 232, 226);
  pdf.line(16, 88, pageWidth - 16, 88);
  pdf.setFont("helvetica", "bold");
  pdf.text("Description", 16, 101);
  pdf.text("Amount paid", pageWidth - 16, 101, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.text(pdf.splitTextToSize(String(receipt.description || "Fee payment"), pageWidth - 80), 16, 111);
  pdf.text(`INR ${money(receipt.amount)}`, pageWidth - 16, 111, { align: "right" });
  pdf.line(16, 130, pageWidth - 16, 130);
  pdf.setFont("helvetica", "normal");
  pdf.text(`Method: ${receipt.method}`, 16, 145);
  pdf.text(`Balance after payment: ${money(receipt.balanceAfter)}`, pageWidth - 16, 145, { align: "right" });
  if (academy?.address) pdf.text(pdf.splitTextToSize(academy.address, pageWidth - 32), 16, 158);
  if (academy?.phone || academy?.email) {
    pdf.text([academy.phone, academy.email].filter(Boolean).join(" · "), 16, 168);
  }
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(116, 128, 119);
  pdf.text("This is a computer-generated receipt.", 16, 184);
  pdf.save(`${receipt.receiptNo}.pdf`);
}
