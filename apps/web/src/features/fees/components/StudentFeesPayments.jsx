import { Download } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";

export function StudentFeesPayments({ summary, payments, feeQrUrl, onReceipt, locale }) {
  const t = (value) => translate(locale, value);

  return <div className="data-page student-fees-page">
    <div className="page-intro"><div><h1>{t("Fees & Payments")}</h1></div></div>
    <div className="fee-summary-grid">
      <div className="metric-card"><div className="metric-top">{t("Your total fee")}</div><div className="metric-value">{summary?.total == null ? t("Not set") : formatFeeAmount(summary.total)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Paid so far")}</div><div className="metric-value">{formatFeeAmount(summary?.paid ?? 0)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Balance due")}</div><div className="metric-value">{summary?.balance == null ? "—" : formatFeeAmount(summary.balance)}</div></div>
    </div>
    <div className="student-fee-grid">
      <section className="panel fee-qr-panel">
        <div className="panel-heading"><div><h2>{t("Payment QR code")}</h2><p>{feeQrUrl ? t("Scan to make a fee payment.") : t("The academy has not added a payment QR code yet.")}</p></div></div>
        {feeQrUrl && <img src={feeQrUrl} alt={t("Academy fee payment QR code")} style={{ width: 220, height: 220, objectFit: "contain" }} />}
      </section>
      <section className="panel student-fee-history">
        <div className="panel-heading"><div><h2>{t("Your payment history")}</h2><p>{t(summary?.feeStatus || "No plan")}</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t("Payment date")}</th><th>{t("Description")}</th><th>{t("Amount")}</th><th>{t("Payment")}</th><th>{t("Receipt")}</th></tr></thead><tbody>
          {payments.map((payment) => <tr key={payment.id}>
            <td>{displayPaymentDate(payment.date)}</td><td>{t(payment.description)}</td>
            <td>{formatFeeAmount(payment.amount)}</td><td><StatusPill locale={locale}>{payment.status}</StatusPill></td>
            <td>{payment.status === "Paid" && payment.receiptNumber ? <button className="question-download-link" type="button" onClick={() => onReceipt(payment)}><Download size={13} />{t("Download PDF")}</button> : "—"}</td>
          </tr>)}
          {payments.length === 0 && <tr><td className="empty-row" colSpan="5">{t("No payment records yet.")}</td></tr>}
        </tbody></table></div>
      </section>
    </div>
  </div>;
}
