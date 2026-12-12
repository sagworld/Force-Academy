import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { getFeeSettings, setFeeSettings } from "../services/feeSettingsService.js";

function validAmount(value) {
  return value === "" || /^\d+(?:\.\d{1,2})?$/.test(String(value));
}

export function FeeDefaultsPanel({ courses, onSaveCourseFee, locale }) {
  const t = (value) => translate(locale, value);
  const [rates, setRates] = useState({ messMonthly: "0", hostelMonthly: "0", otherFee: "0" });
  const [courseAmounts, setCourseAmounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    getFeeSettings()
      .then((result) => {
        if (active) setRates({
          messMonthly: String(result.messMonthly ?? 0),
          hostelMonthly: String(result.hostelMonthly ?? 0),
          otherFee: String(result.otherFee ?? 0),
        });
      })
      .catch((caughtError) => {
        if (active) setError(caughtError?.message || t("Could not load fee rates."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function saveRates(event) {
    event.preventDefault();
    if (!validAmount(rates.messMonthly) || !validAmount(rates.hostelMonthly) || !validAmount(rates.otherFee)) {
      setError(t("Enter valid amounts with no more than two decimal places."));
      return;
    }
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const result = await setFeeSettings({
        messMonthly: rates.messMonthly || "0",
        hostelMonthly: rates.hostelMonthly || "0",
        otherFee: rates.otherFee || "0",
      });
      setRates({
        messMonthly: String(result.messMonthly),
        hostelMonthly: String(result.hostelMonthly),
        otherFee: String(result.otherFee),
      });
      setSaved(true);
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not save fee rates."));
    } finally {
      setSaving(false);
    }
  }

  async function saveCourse(course) {
    const raw = courseAmounts[course.id] ?? (course.feeAmount == null ? "" : String(course.feeAmount));
    if (!validAmount(raw)) {
      setError(t("Enter a valid amount with no more than two decimal places."));
      return;
    }
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      await onSaveCourseFee(course, raw === "" ? null : Number(raw));
      setCourseAmounts((current) => ({ ...current, [course.id]: raw }));
      setSaved(true);
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not save the course fee."));
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel fee-defaults-panel">
    <div className="panel-heading">
      <div><h2>{t("Fee defaults")}</h2><p>{t("Set standard course fees, a one-time Other fee, and monthly Mess/Hostel rates. Student-specific rates can be adjusted separately.")}</p></div>
    </div>
    {loading ? <p role="status">{t("Loading...")}</p> : <>
      <div className="fee-defaults-section">
        <h3>{t("Fixed course fees")}</h3>
        <div className="fee-default-course-list">
          {courses.map((course) => <div className="fee-default-course-row" key={course.id}>
            <b>{course.name}</b>
            <label className="fee-amount-input"><span>₹</span><input
              type="number" min="0" step="0.01" value={courseAmounts[course.id] ?? (course.feeAmount == null ? "" : String(course.feeAmount))}
              aria-label={`${t("Default course fee")} — ${course.name}`}
              onChange={(event) => setCourseAmounts((current) => ({ ...current, [course.id]: event.target.value }))}
            /></label>
            <button type="button" className="button button-outline fee-save-button" disabled={saving} onClick={() => saveCourse(course)}>{t("Save")}</button>
          </div>)}
          {courses.length === 0 && <p className="muted-cell">{t("Create a course before setting its fixed fee.")}</p>}
        </div>
      </div>
      <form className="fee-defaults-section" onSubmit={saveRates}>
        <h3>{t("Monthly services")}</h3>
        <div className="fee-rates-form">
          <label className="field-label">{t("Mess — monthly")}
            <input type="number" min="0" step="0.01" value={rates.messMonthly} onChange={(event) => setRates((current) => ({ ...current, messMonthly: event.target.value }))} />
          </label>
          <label className="field-label">{t("Hostel — monthly")}
            <input type="number" min="0" step="0.01" value={rates.hostelMonthly} onChange={(event) => setRates((current) => ({ ...current, hostelMonthly: event.target.value }))} />
          </label>
          <label className="field-label">{t("Other fee — one-time")}
            <input type="number" min="0" step="0.01" value={rates.otherFee} onChange={(event) => setRates((current) => ({ ...current, otherFee: event.target.value }))} />
          </label>
          <button type="submit" className="button button-dark" disabled={saving}><Check size={15} />{t(saving ? "Saving..." : "Save defaults")}</button>
        </div>
        <p className="fee-defaults-note">{t("Rates set here are defaults for new student plans. Existing student rates stay unchanged.")}</p>
      </form>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {saved && <p className="fee-saved-message" role="status">{t("Fee defaults saved.")}</p>}
  </section>;
}