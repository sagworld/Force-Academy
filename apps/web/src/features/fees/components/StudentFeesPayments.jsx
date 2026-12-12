import { Download } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";

export function StudentFeesPayments({ summary, feePlan, payments, onReceipt, locale }) {
  const t = (value) => translate(locale, value);

  return <div className="data-page student-fees-page">
    <div className="page-intro"><div><h1>{t("Fees & Payments")}</h1></div></div>
    <div className="fee-summary-grid">
      <div className="metric-card"><div className="metric-top">{t("Your total fee")}</div><div className="metric-value">{summary?.total == null ? t("Not set") : formatFeeAmount(summary.total)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Paid so far")}</div><div className="metric-value">{formatFeeAmount(summary?.paid ?? 0)}</div></div>
      <div className="metric-card"><div className="metric-top">{t("Balance due")}</div><div className="metric-value">{summary?.balance == null ? "—" : formatFeeAmount(summary.balance)}</div></div>
    </div>
    <section className="panel fee-charge-breakdown">
      <div className="panel-heading"><div><h2>{t("Fee breakdown")}</h2><p>{t("Your course, monthly services, and other charges.")}</p></div></div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>{t("Fee type")}</th><th>{t("Description")}</th><th>{t("Billing period")}</th><th>{t("Amount")}</th></tr></thead>
        <tbody>
          {(feePlan?.charges || []).map((charge) => <tr key={charge.id}>
            <td>{t(charge.category)}</td><td>{charge.description}</td>
            <td>{charge.billingMonth || t("One-time")}</td><td>{formatFeeAmount(charge.amount)}</td>
          </tr>)}
          {!feePlan?.charges?.length && <tr><td className="empty-row" colSpan="4">{t("No itemized charges yet.")}</td></tr>}
        </tbody>
      </table></div>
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
  </div>;
}
