import { useState } from "react";
import { Check, Filter, Plus, Search, Settings2, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount, displayPaymentDate } from "../../../shared/utils/index.js";
import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";

const methods = ["Cash", "UPI", "Card", "Bank", "Cheque", "Other"];
const feeStatuses = ["All students", "Paid up", "Fee due", "No plan"];

function isValidAmount(value) {
  return /^\d+(?:\.\d{1,2})?$/.test(String(value ?? "").trim())
    && Number(value) > 0;
}

function PaymentModal({ record, students, locale, onClose, onSave, idempotencyKey }) {
  const t = (value) => translate(locale, value);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = String(form.get("amount") || "").trim();
    if (!isValidAmount(amount)) {
      setError(t("Enter a valid amount greater than zero, with no more than two decimal places."));
      return;
    }
    const values = {
      studentId: String(form.get("studentId") || ""),
      amount,
      method: String(form.get("method") || ""),
      description: String(form.get("description") || "").trim(),
      reference: String(form.get("reference") || "").trim() || null,
    };
    if (!values.description) {
      setError(t("Enter a payment description."));
      return;
    }
    if (record) {
      values.dueOn = String(form.get("dueOn") || "") || null;
    } else {
      values.status = String(form.get("status") || "Paid");
      values.paidOn = String(form.get("paidOn") || "") || undefined;
      values.dueOn = String(form.get("dueOn") || "") || null;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(values, idempotencyKey, record);
      onClose();
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not save this payment."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal" onSubmit={submit}>
      <div className="modal-heading">
        <div><span className="modal-kicker">{t(record ? "UPDATE PAYMENT" : "NEW PAYMENT")}</span><h2>{t(record ? "Edit payment" : "Record payment")}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      <div className="modal-fields">
        <label className="field-label">{t("Student")}
          <select name="studentId" defaultValue={record?.studentId || ""} required disabled={Boolean(record)}>
            <option value="">{t("Select a student")}</option>
          {students.map((student) => {
            const id = student.studentId || student.id;
            return <option key={id} value={id}>{student.name} · {student.prn}</option>;
          })}
          </select>
        </label>
        <label className="field-label">{t("Amount")}
          <input name="amount" type="number" min="0.01" step="0.01" defaultValue={record?.amount ?? ""} placeholder={t("Amount in rupees")} required />
        </label>
        {!record && <label className="field-label">{t("Payment status")}
          <select name="status" defaultValue="Paid">
            {["Paid", "Pending", "Overdue"].map((status) => <option key={status} value={status}>{t(status)}</option>)}
          </select>
        </label>}
        <label className="field-label">{t("Payment method")}
          <select name="method" defaultValue={record?.method || "Cash"} required>
            {methods.map((method) => <option key={method} value={method}>{t(method)}</option>)}
          </select>
        </label>
        {!record && <label className="field-label">{t("Paid on")}
          <input name="paidOn" type="date" defaultValue={record?.paidOn || ""} />
        </label>}
        <label className="field-label">{t("Due on")}
          <input name="dueOn" type="date" defaultValue={record?.dueOn || ""} />
        </label>
        <label className="field-label">{t("Description")}
          <input name="description" maxLength="500" defaultValue={record?.description || ""} required />
        </label>
        <label className="field-label">{t("Reference")}
          <input name="reference" maxLength="120" defaultValue={record?.reference || ""} />
        </label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        <button type="submit" className="button button-dark" disabled={saving}><Check size={15} />{t(saving ? "Saving..." : "Save payment")}</button>
      </div>
    </form>
  </div>;
}

function VoidModal({ payment, locale, onClose, onSave }) {
  const t = (value) => translate(locale, value);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") || "").trim();
    if (reason.length < 3 || reason.length > 200) {
      setError(t("Enter a reason between 3 and 200 characters."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(payment.id, reason);
      onClose();
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not void this payment."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal" onSubmit={submit}>
      <div className="modal-heading"><div><span className="modal-kicker">{t("CANCEL PAYMENT")}</span><h2>{t("Void payment")}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
      <div className="modal-fields">
        <label className="field-label">{t("Reason")}
          <textarea name="reason" minLength="3" maxLength="200" required />
        </label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        <button type="submit" className="button button-dark" disabled={saving}>{t(saving ? "Saving..." : "Void payment")}</button>
      </div>
    </form>
  </div>;
}

export function AdminFeeManagement({
  overview, payments, batches, search, onSearch, batchId, onBatchChange,
  feeStatus, onFeeStatusChange, page, total, onPageChange, onSaveFee,
  onSavePayment, onMarkPaid, onVoidPayment, onReceipt, onViewStudent,
  students, feeQrUrl, onUploadFeeQr, onClearFeeQr, locale,
}) {
  const t = (value) => translate(locale, value);
  const [feeValues, setFeeValues] = useState({});
  const [feeErrors, setFeeErrors] = useState({});
  const [paymentModal, setPaymentModal] = useState(null);
  const [voidTarget, setVoidTarget] = useState(null);
  const [qrUploading, setQrUploading] = useState(false);
  const [qrError, setQrError] = useState("");
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function saveFee(student) {
    const rawValue = feeValues[student.studentId] ?? (student.total == null ? "" : String(student.total));
    if (rawValue !== "" && !/^\d+(?:\.\d{1,2})?$/.test(String(rawValue))) {
      setFeeErrors((current) => ({ ...current, [student.studentId]: t("Enter a valid amount with no more than two decimal places.") }));
      return;
    }

    async function uploadQr(event) {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      setQrUploading(true);
      setQrError("");
      try {
        await onUploadFeeQr(file);
      } catch (error) {
        setQrError(error?.message || t("Could not upload the payment QR."));
      } finally {
        setQrUploading(false);
      }
    }
    try {
      await onSaveFee(student.studentId, rawValue);
      setFeeErrors((current) => ({ ...current, [student.studentId]: "" }));
    } catch (error) {
      setFeeErrors((current) => ({ ...current, [student.studentId]: error?.message || t("Could not save this fee plan.") }));
    }
  }

  return <div className="fee-admin-tools">
    <section className="panel fee-plans-panel">
      <div className="panel-heading"><div><h2>{t("Fee overview")}</h2><p>{t("Search students, review authoritative balances, and set each fee plan.")}</p></div><button className="button button-dark" type="button" onClick={() => setPaymentModal({ record: null, key: crypto.randomUUID() })}><Plus size={15} />{t("Record payment")}</button></div>
      <div className="records-toolbar">
        <div className="records-count"><b>{total} {t(total === 1 ? "student" : "students")}</b></div>
        <div className="toolbar-actions">
          <label className="table-search"><Search size={15} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder={t("Search students...")} /></label>
          <label className="filter-control"><Filter size={15} /><select value={batchId} onChange={(event) => onBatchChange(event.target.value)}><option value="">{t("All batches")}</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></label>
          <label className="filter-control"><Filter size={15} /><select value={feeStatus} onChange={(event) => onFeeStatusChange(event.target.value)}>{feeStatuses.map((status) => <option key={status} value={status}>{t(status)}</option>)}</select></label>
        </div>
      </div>
      <div className="table-scroll"><table className="data-table fee-plan-table"><thead><tr><th>{t("Student")}</th><th>{t("Batch")}</th><th>{t("Total fee")}</th><th>{t("Paid so far")}</th><th>{t("Balance due")}</th><th>{t("Fee status")}</th><th>{t("Actions")}</th></tr></thead><tbody>
        {overview.map((student) => <tr key={student.studentId}>
          <td><div className="person-cell"><Avatar name={student.name} /><div><button type="button" className="course-link" onClick={() => onViewStudent(student.studentId)}>{student.name}</button><small>{student.prn}</small></div></div></td>
          <td>{student.batchName || "—"}</td>
          <td><label className="fee-amount-input"><span>₹</span><input type="number" min="0" step="0.01" aria-label={`${t("Total fee")} — ${student.name}`} value={feeValues[student.studentId] ?? (student.total == null ? "" : String(student.total))} onChange={(event) => setFeeValues((current) => ({ ...current, [student.studentId]: event.target.value }))} /></label>{feeErrors[student.studentId] && <span className="fee-input-error">{feeErrors[student.studentId]}</span>}</td>
          <td>{formatFeeAmount(student.paid)}</td><td>{student.balance == null ? "—" : formatFeeAmount(student.balance)}</td>
          <td><StatusPill locale={locale}>{student.feeStatus}</StatusPill></td>
          <td><button className="button button-outline fee-save-button" type="button" onClick={() => saveFee(student)}>{t("Save fee")}</button></td>
        </tr>)}
        {overview.length === 0 && <tr><td className="empty-row" colSpan="7">{t("No students found.")}</td></tr>}
      </tbody></table></div>
      <div className="table-pagination"><span>{t("Page")} {page} {t("of")} {totalPages}</span><div><button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>{t("Previous")}</button><button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>{t("Next")}</button></div></div>
    </section>

    <section className="panel fee-plans-panel">
      <div className="panel-heading"><div><h2>{t("Payment history")}</h2><p>{t("Paid, due, and voided payment records.")}</p></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>{t("Student")}</th><th>{t("Amount")}</th><th>{t("Payment date")}</th><th>{t("Method")}</th><th>{t("Status")}</th><th>{t("Receipt")}</th><th>{t("Actions")}</th></tr></thead><tbody>
        {payments.map((payment) => <tr key={payment.id}>
          <td><div className="person-cell"><div><b>{payment.studentName}</b><small>{payment.prn}</small></div></div></td>
          <td>{formatFeeAmount(payment.amount)}</td>
          <td>{displayPaymentDate(payment.date)}</td>
          <td>{t(payment.method)}</td>
          <td><StatusPill locale={locale}>{payment.status}</StatusPill></td>
          <td>{payment.status === "Paid" && payment.receiptNumber ? <button className="question-download-link" type="button" onClick={() => onReceipt(payment)}>{payment.receiptNumber}</button> : "—"}</td>
          <td><div className="row-actions">
            {(payment.status === "Pending" || payment.status === "Overdue") && <>
              <button type="button" title={t("Edit record")} onClick={() => setPaymentModal({ record: payment, key: null })}><Settings2 size={15} /></button>
              <button type="button" className="button button-outline" onClick={async () => {
                try {
                  await onMarkPaid(payment.id, { method: payment.method });
                } catch (error) {
                  console.error("Could not mark payment as paid.", error);
                }
              }}>{t("Mark paid")}</button>
            </>}
            {(payment.status === "Paid" || payment.status === "Pending" || payment.status === "Overdue")
              && <button type="button" title={t("Void payment")} onClick={() => setVoidTarget(payment)}>{t("Void")}</button>}
          </div></td>
        </tr>)}
        {payments.length === 0 && <tr><td className="empty-row" colSpan="7">{t("No payment records yet.")}</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel fee-plans-panel fee-qr-panel">
      <div className="panel-heading"><div><h2>{t("Payment QR")}</h2><p>{t("Upload the QR image students can use for fee payments.")}</p></div></div>
      <label className="field-label">{t("Payment QR image")}
        <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={qrUploading} onChange={uploadQr} />
        <span>{t("PNG, JPEG, or WEBP; maximum 1 MB.")}</span>
      </label>
      {qrUploading && <p role="status">{t("Uploading QR...")}</p>}
      {qrError && <p className="form-error" role="alert">{qrError}</p>}
      {feeQrUrl && <div className="person-cell">
        <img src={feeQrUrl} alt={t("Academy fee payment QR code")} style={{ width: 180, height: 180, objectFit: "contain" }} />
        <button type="button" className="button button-outline" disabled={qrUploading} onClick={async () => {
          setQrUploading(true);
          setQrError("");
          try {
            await onClearFeeQr();
          } catch (error) {
            setQrError(error?.message || t("Could not remove the payment QR."));
          } finally {
            setQrUploading(false);
          }
        }}>{t("Remove QR")}</button>
      </div>}
    </section>
    {paymentModal && <PaymentModal
      record={paymentModal.record}
      students={students}
      locale={locale}
      idempotencyKey={paymentModal.key}
      onClose={() => setPaymentModal(null)}
      onSave={onSavePayment}
    />}
    {voidTarget && <VoidModal
      payment={voidTarget}
      locale={locale}
      onClose={() => setVoidTarget(null)}
      onSave={onVoidPayment}
    />}
  </div>;
}
