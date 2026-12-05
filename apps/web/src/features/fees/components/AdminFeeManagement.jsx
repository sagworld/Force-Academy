import { useEffect, useState } from "react";



import { translate } from "../../../shared/i18n/index.js";
import { parseFeeAmount, formatFeeAmount, paymentBelongsToStudent } from "../../../shared/utils/index.js";

import { Avatar } from "../../../shared/components/ui/index.js";


export function AdminFeeManagement({ students, payments, studentFees, feeQrCode, onSaveFee, onSaveQr, locale }) {
  const t = (value) => translate(locale, value);
  const [feeValues, setFeeValues] = useState(studentFees || {});
  const [feeErrors, setFeeErrors] = useState({});
  const [qrError, setQrError] = useState("");

  useEffect(() => setFeeValues(studentFees || {}), [studentFees]);

  function saveFee(studentId) {
    const rawValue = feeValues[studentId];
    if (rawValue === "" || rawValue === null || rawValue === undefined) {
      onSaveFee(studentId, null);
      setFeeErrors((current) => ({ ...current, [studentId]: "" }));
      return;
    }
    const amount = Number(rawValue);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFeeErrors((current) => ({ ...current, [studentId]: t("Enter a fee greater than zero.") }));
      return;
    }
    onSaveFee(studentId, amount);
    setFeeErrors((current) => ({ ...current, [studentId]: "" }));
  }

  function uploadQr(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024) {
      setQrError(t("Payment QR must be a PNG, JPEG, or WEBP image under 1 MB."));
      event.currentTarget.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setQrError(t("Could not read the payment QR image."));
        return;
      }
      onSaveQr(reader.result);
      setQrError("");
    };
    reader.onerror = () => setQrError(t("Could not read the payment QR image."));
    reader.readAsDataURL(file);
  }

  function studentPayments(student) {
    return payments.filter((payment) => paymentBelongsToStudent(payment, student));
  }

  function paidAmountFor(student) {
    return studentPayments(student)
      .filter((payment) => payment.status?.toLowerCase() === "paid")
      .reduce((sum, payment) => sum + parseFeeAmount(payment.amount), 0);
  }

  return <div className="fee-admin-tools">
    <section className="panel fee-qr-admin-panel">
      <div className="fee-admin-copy"><div><h2>{t("Payment QR code")}</h2><p>{t("Upload a QR image for students to use when paying their fees.")}</p></div></div>
      <div className="fee-qr-admin-content">
        {feeQrCode
          ? <img className="admin-fee-qr" src={feeQrCode} alt={t("Academy fee payment QR code")} />
          : <div className="fee-qr-empty">{t("No payment QR uploaded.")}</div>}
        <div className="fee-qr-actions">
          <label className="button button-outline fee-qr-upload">{t(feeQrCode ? "Replace QR code" : "Upload QR code")}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadQr} /></label>
          {feeQrCode && <button className="button button-outline" type="button" onClick={() => { onSaveQr(""); setQrError(""); }}>{t("Remove QR code")}</button>}
          {qrError && <span className="form-error" role="alert">{qrError}</span>}
        </div>
      </div>
    </section>

    <section className="panel fee-plans-panel">
      <div className="panel-heading"><div><h2>{t("Student fee amounts")}</h2><p>{t("Set each student's total fee and review payments received.")}</p></div></div>
      <div className="table-scroll"><table className="data-table fee-plan-table"><thead><tr><th>{t("Student")}</th><th>{t("Total fee")}</th><th>{t("Paid so far")}</th><th>{t("Balance due")}</th><th>{t("Actions")}</th></tr></thead><tbody>
        {students.map((student) => {
          const paid = paidAmountFor(student);
          const fee = studentFees?.[student.id];
          const total = fee === "" || fee === undefined || fee === null ? null : parseFeeAmount(fee);
          return <tr key={student.id}>
            <td><div className="person-cell"><Avatar {...student} /><div><b>{student.name}</b><small>{student.id}</small></div></div></td>
            <td><label className="fee-amount-input"><span>₹</span><input type="number" min="0.01" step="0.01" value={feeValues[student.id] ?? ""} aria-label={`${t("Total fee")} — ${student.name}`} onChange={(event) => setFeeValues((current) => ({ ...current, [student.id]: event.target.value }))} /></label>{feeErrors[student.id] && <span className="fee-input-error">{feeErrors[student.id]}</span>}</td>
            <td>{formatFeeAmount(paid)}</td><td>{total === null ? "—" : formatFeeAmount(Math.max(0, total - paid))}</td>
            <td><button className="button button-outline fee-save-button" type="button" onClick={() => saveFee(student.id)}>{t("Save fee")}</button></td>
          </tr>;
        })}
        {students.length === 0 && <tr><td className="empty-row" colSpan="5">{t("No students found.")}</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
