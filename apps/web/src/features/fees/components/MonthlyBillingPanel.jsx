import { useEffect, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { translate } from "../../../shared/i18n/index.js";
import { formatFeeAmount } from "../../../shared/utils/fees.js";
import { generateMonthlyFees, getMonthlyFeePreview } from "../services/feeSettingsService.js";

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function MonthlyBillingPanel({ locale, onGenerated }) {
  const t = (value) => translate(locale, value);
  const [month, setMonth] = useState(currentMonth);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refreshPreview() {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      setPreview(await getMonthlyFeePreview(month));
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not load the monthly fee preview."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshPreview();
  }, [month]);

  async function generate() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await generateMonthlyFees(month);
      setPreview(result);
      setMessage(t("Monthly fees generated."));
      onGenerated();
    } catch (caughtError) {
      setError(caughtError?.message || t("Could not generate monthly fees."));
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel monthly-billing-panel">
    <div className="panel-heading">
      <div><h2>{t("Monthly Mess & Hostel billing")}</h2><p>{t("Review opted-in students and add this month's charges once.")}</p></div>
      <CalendarDays size={18} />
    </div>
    <div className="monthly-billing-toolbar">
      <label className="field-label">{t("Billing month")}
        <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
      </label>
      <button type="button" className="button button-outline" disabled={loading} onClick={refreshPreview}><RefreshCw size={14} />{t("Refresh preview")}</button>
    </div>
    {loading ? <p role="status">{t("Loading...")}</p> : preview && <>
      <div className="monthly-billing-summary">
        <div><span>{t("Students with fees to add")}</span><b>{preview.studentsToAdd}</b></div>
        <div><span>{t("Charges to add")}</span><b>{preview.chargesToAdd}</b></div>
        <div><span>{t("Amount to add")}</span><b>{formatFeeAmount(preview.amountToAdd)}</b></div>
        <div><span>{t("Already generated")}</span><b>{preview.alreadyGeneratedCount} · {formatFeeAmount(preview.alreadyGenerated)}</b></div>
      </div>
      <div className="monthly-billing-footer">
        <span>{t("Only enabled Mess/Hostel services are billed. Re-running this month will not duplicate charges.")}</span>
        <button type="button" className="button button-dark" disabled={saving || preview.chargesToAdd === 0} onClick={generate}>{t(saving ? "Generating..." : "Generate monthly fees")}</button>
      </div>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="fee-saved-message" role="status">{message}</p>}
  </section>;
}