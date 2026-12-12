import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { getStudentFeePlan } from "../services/feeSettingsService.js";

function categoryCharge(charges, category) {
  return charges.find((charge) => charge.category === category && !charge.billingMonth);
}

export function FeePlanDialog({ student, locale, onClose, onSave }) {
  const t = (value) => translate(locale, value);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getStudentFeePlan(student.studentId)
      .then((result) => {
        if (!active) return;
        const charges = result.charges || [];
        const service = (name) => result.services?.find((item) => item.service === name);
        const books = categoryCharge(charges, "Books");
        const kit = categoryCharge(charges, "Kit");
        const other = categoryCharge(charges, "Other");
        const previousPlan = charges.find((charge) => charge.category === "Previous fees");
        setPlan({
          courseFee: result.courseFee ?? previousPlan?.amount ?? result.courseDefaultFee ?? "",
          booksFee: books?.amount ?? "",
          booksDescription: books?.description || "Books",
          kitFee: kit?.amount ?? "",
          kitDescription: kit?.description || "Kit",
          otherFee: other?.amount ?? (result.total === null ? result.otherDefaultFee || "" : ""),
          otherDescription: other?.description || "Other fee",
          messEnabled: service("Mess")?.enabled ?? false,
          messMonthly: service("Mess")?.monthlyAmount ?? "",
          hostelEnabled: service("Hostel")?.enabled ?? false,
          hostelMonthly: service("Hostel")?.monthlyAmount ?? "",
          charges,
        });
      })
      .catch((caughtError) => {
        if (active) setError(caughtError?.message || t("Could not load this student's fee plan."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [student.studentId]);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const readAmount = (key) => String(form.get(key) || "").trim();
    const values = {
      courseFee: readAmount("courseFee"),
      booksFee: readAmount("booksFee"),
      booksDescription: String(form.get("booksDescription") || "").trim(),
      kitFee: readAmount("kitFee"),
      kitDescription: String(form.get("kitDescription") || "").trim(),
      otherFee: readAmount("otherFee"),
      otherDescription: String(form.get("otherDescription") || "").trim(),
      messEnabled: form.get("messEnabled") === "on",
      messMonthly: readAmount("messMonthly"),
      hostelEnabled: form.get("hostelEnabled") === "on",
      hostelMonthly: readAmount("hostelMonthly"),
    };
    const amounts = [values.courseFee, values.booksFee, values.kitFee, values.otherFee, values.messMonthly, values.hostelMonthly];
    if (amounts.some((amount) => amount && !/^\d+(?:\.\d{1,2})?$/.test(amount))) {
      setError(t("Enter valid amounts with no more than two decimal places."));
      return;
    }
    if ((values.messEnabled && Number(values.messMonthly) <= 0)
      || (values.hostelEnabled && Number(values.hostelMonthly) <= 0)) {
      setError(t("Enter a monthly amount before enabling Mess or Hostel."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(student.studentId, values);
      onClose();
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not save this student's fee plan."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="record-modal fee-plan-dialog" onSubmit={submit}>
      <div className="modal-heading">
        <div><span className="modal-kicker">{t("STUDENT FEES")}</span><h2>{t("Manage fees")} · {student.name}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>
      {loading ? <p role="status">{t("Loading...")}</p> : plan && <>
        <div className="fee-dialog-section">
          <h3>{t("Fixed fee")}</h3>
          <label className="field-label">{t("Course fee")}
            <input name="courseFee" type="number" min="0" step="0.01" defaultValue={plan.courseFee} />
          </label>
        </div>
        <div className="fee-dialog-section">
          <h3>{t("Monthly services")}</h3>
          {["Mess", "Hostel"].map((service) => {
            const key = service.toLowerCase();
            return <div className="fee-service-row" key={service}>
              <label className="fee-service-toggle"><input name={`${key}Enabled`} type="checkbox" defaultChecked={plan[`${key}Enabled`]} /><span>{t(service)}</span></label>
              <label className="field-label">{t("Monthly amount")}
                <input name={`${key}Monthly`} type="number" min="0" step="0.01" defaultValue={plan[`${key}Monthly`]} />
              </label>
            </div>;
          })}
        </div>
        <div className="fee-dialog-section">
          <h3>{t("Variable charges")}</h3>
          {["books", "kit", "other"].map((category) => <div className="fee-variable-row" key={category}>
            <label className="field-label">{t(category === "books" ? "Books" : category === "kit" ? "Kit" : "Other")}
              <input name={`${category}Description`} maxLength="120" defaultValue={plan[`${category}Description`]} />
            </label>
            <label className="field-label">{t("Amount")}
              <input name={`${category}Fee`} type="number" min="0" step="0.01" defaultValue={plan[`${category}Fee`]} />
            </label>
          </div>)}
        </div>
        {plan.charges.some((charge) => charge.billingMonth) && <div className="fee-dialog-section">
          <h3>{t("Billed months")}</h3>
          <div className="fee-billed-months">{plan.charges.filter((charge) => charge.billingMonth).map((charge) => (
            <span key={charge.id}>{t(charge.category)} · {charge.billingMonth} · {formatFeeAmount(charge.amount)}</span>
          ))}</div>
        </div>}
      </>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-footer">
        <button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button>
        <button type="submit" className="button button-dark" disabled={loading || saving}><Check size={15} />{t(saving ? "Saving..." : "Save fees")}</button>
      </div>
    </form>
  </div>;
}