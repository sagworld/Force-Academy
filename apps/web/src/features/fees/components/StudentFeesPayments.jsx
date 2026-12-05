
import { Download } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { parseFeeAmount, formatFeeAmount, paymentBelongsToStudent, displayPaymentDate } from "../../../shared/utils/index.js";

import { StatusPill } from "../../../shared/components/ui/index.js";


export function StudentFeesPayments({ user, students, payments, studentFees, feeQrCode, onReceipt, locale }) {
  const t = (value) => translate(locale, value);
  const student = students.find((item) =>
    item.email?.toLowerCase() === user.email?.toLowerCase()
      || item.name.trim().toLowerCase() === user.name.trim().toLowerCase(),
  );
  const ownPayments = payments
    .filter((payment) => student
      ? paymentBelongsToStudent(payment, student)
      : payment.name?.trim().toLowerCase() === user.name.trim().toLowerCase())
    .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime());
  const feeValue = student ? studentFees?.[student.id] : null;
  const totalFee = feeValue === "" || feeValue === undefined || feeValue === null ? null : parseFeeAmount(feeValue);
  const paidAmount = ownPayments
    .filter((payment) => payment.status?.toLowerCase() === "paid")
    .reduce((sum, payment) => sum + parseFeeAmount(payment.amount), 0);
  const balance = totalFee === null ? null : Math.max(0, totalFee - paidAmount);
  const formatMoney = (value) => formatFeeAmount(value);

  return <div className="data-page student-fees-page">
    <div className="page-intro"><div><h1>{t("Fees & Payments")}</h1></div></div>
    <div className="fee-summary-grid">
      <div className="metric-card"><div className="metric-top">{t("Your total fee")}</div><div className="metric-value">{totalFee === null ? t("Not set") : formatMoney(totalFee)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Paid so far")}</div><div className="metric-value">{formatMoney(paidAmount)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Balance due")}</div><div className="metric-value">{balance === null ? "—" : formatMoney(balance)}</div></div>
    </div>
    <div className="student-fee-grid">
      <section className="panel fee-qr-panel">
        <div className="panel-heading"><div><h2>{t("Payment QR code")}</h2><p>{t("Scan this QR to make your fee payment.")}</p></div></div>
        {feeQrCode
          ? <img className="student-fee-qr" src={feeQrCode} alt={t("Academy fee payment QR code")} />
          : <p className="student-empty-state">{t("Payment QR has not been added yet.")}</p>}
      </section>
      <section className="panel student-fee-history">
        <div className="panel-heading"><div><h2>{t("Your payment history")}</h2><p>{student ? `${student.name} · ${student.id}` : t("Your student profile is not linked yet.")}</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t("Payment date")}</th><th>{t("Description")}</th><th>{t("Amount")}</th><th>{t("Payment")}</th><th>{t("Receipt")}</th></tr></thead><tbody>
          {ownPayments.map((payment) => <tr key={payment.id}><td>{displayPaymentDate(payment.date)}</td><td>{t(payment.description)}</td><td>{payment.amount}</td><td><StatusPill locale={locale}>{payment.status}</StatusPill></td><td>{payment.receiptNumber ? <button className="question-download-link" onClick={() => onReceipt(payment)}><Download size={13} />{t("Download PDF")}</button> : "—"}</td></tr>)}
          {ownPayments.length === 0 && <tr><td className="empty-row" colSpan="5">{t("No payment records yet.")}</td></tr>}
        </tbody></table></div>
      </section>
    </div>
  </div>;
}
