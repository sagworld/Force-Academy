import { useState } from "react";
import { Check, X } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { createEmptyGroundForm, normalizeGroundEntry } from "../../../shared/utils/index.js";
import { GroundActivityTabs } from "./GroundActivityTabs.jsx";




export function AdminGroundEntryModal({ student, entry, date, initialTab = "1600", onClose, onSaveEntry, locale }) {
  const t = (value) => translate(locale, value);
  const [form, setForm] = useState(() => entry ? normalizeGroundEntry(entry) : createEmptyGroundForm());
  const [formError, setFormError] = useState("");

  function updateActivityRow(field, id, key, value) {
    setForm((current) => ({
      ...current,
      [field]: current[field].map((row) => row.id === id ? { ...row, [key]: value } : row),
    }));
  }
  function removeActivityRow(field, id) {
    setForm((current) => ({ ...current, [field]: current[field].filter((row) => row.id !== id) }));
  }
  function addActivityRow(field, row) {
    setForm((current) => ({ ...current, [field]: [...current[field], row] }));
  }
  function submit(event) {
    event.preventDefault();
    const runs = form.runs.filter((run) => run.timeSeconds !== "" || ![100, 1600, 5000, 10000].includes(Number(run.distanceMeters)));
    if (runs.length > 20 || runs.some((run) => run.distanceMeters === "" || run.timeSeconds === "")
      || runs.some((run) => !Number.isInteger(Number(run.distanceMeters)) || !Number.isFinite(Number(run.timeSeconds))
        || Number(run.distanceMeters) < 1 || Number(run.distanceMeters) > 10000
        || Number(run.timeSeconds) <= 0 || Number(run.timeSeconds) > 36000)) {
      setFormError(t("Enter both distance and time for each running entry."));
      return;
    }
    const shotPutThrows = form.shotPutThrows.filter((attempt) => attempt.distanceMeters !== "");
    if (shotPutThrows.length > 20 || shotPutThrows.some((attempt) => !Number.isFinite(Number(attempt.distanceMeters))
      || Number(attempt.distanceMeters) <= 0 || Number(attempt.distanceMeters) > 100)) {
      setFormError(t("Enter a positive distance for each shot-put throw."));
      return;
    }
    const otherActivities = form.otherActivities.filter((activity) => activity.name.trim() || activity.details.trim());
    if (otherActivities.length > 10 || otherActivities.some((activity) => !activity.name.trim()
      || activity.name.trim().length > 80 || activity.details.trim().length > 500)) {
      setFormError(t("Please name each custom activity before saving."));
      return;
    }
    if (!runs.length && !shotPutThrows.length && !otherActivities.length) {
      setFormError(t("Training log must include at least one completed activity."));
      return;
    }
    if (form.notes.length > 1000) {
      setFormError(t("Practice notes are too long."));
      return;
    }
    onSaveEntry({
      id: entry?.id || `${student.id}-${date}`,
      studentId: student.id,
      name: student.name,
      batch: student.batch || t("Unassigned batch"),
      date,
      runs: runs.map((run) => ({ ...run, distanceMeters: Number(run.distanceMeters), timeSeconds: Number(run.timeSeconds) })),
      shotPutThrows: shotPutThrows.map((attempt) => ({ ...attempt, distanceMeters: Number(attempt.distanceMeters) })),
      otherActivities: otherActivities.map((activity) => ({ ...activity, name: activity.name.trim(), details: activity.details.trim() })),
      notes: form.notes.trim(),
    });
    onClose();
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="ground-entry-modal" onSubmit={submit}>
      <div className="modal-heading"><div><span className="modal-kicker">{t("STUDENT TRAINING LOG")}</span><h2>{student.name}</h2><p>{date}</p></div><button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button></div>
      <div className="ground-entry-modal-body">
        <GroundActivityTabs form={form} analysis={entry?.analysis} initialTab={initialTab} updateActivityRow={updateActivityRow} removeActivityRow={removeActivityRow} addActivityRow={addActivityRow} locale={locale} />
        <label className="field-label ground-notes-field">{t("Practice notes (optional)")}<textarea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} rows="3" maxLength="1000" placeholder={t("Practice notes (optional)")} /></label>
        {formError && <div className="form-error ground-form-error" role="alert">{formError}</div>}
      </div>
      <div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>{t("Cancel")}</button><button type="submit" className="button button-dark"><Check size={15} />{t("Save daily log")}</button></div>
    </form>
  </div>;
}
