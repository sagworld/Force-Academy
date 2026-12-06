import { useEffect, useState } from "react";
import { CalendarDays, Check, Search, Settings2, Target, Timer } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, createEmptyGroundForm, normalizeGroundEntry } from "../../../shared/utils/index.js";

import { Avatar } from "../../../shared/components/ui/index.js";
import { GroundActivityTabs } from "./GroundActivityTabs.jsx";
import { AdminGroundEntryModal } from "./AdminGroundEntryModal.jsx";

export function GroundManagement({ user, students, batches = [], entries, targets, search, setSearch, onSaveEntry, onSaveTargets, locale }) {
  const t = (value) => translate(locale, value);
  const today = localDateKey(new Date());
  const isStudent = user.role === "student";
  const managedStudents = students;
  const ownStudent = students.find((student) => student.id === user.studentId);
  const ownStudentId = ownStudent?.id || user.studentId;
  const [selectedDate, setSelectedDate] = useState(today);
  const [form, setForm] = useState(createEmptyGroundForm);
  const [formError, setFormError] = useState("");
  const [adminEditing, setAdminEditing] = useState(null);
  const [activeReportTab, setActiveReportTab] = useState("100");
  const [standardForm, setStandardForm] = useState({
    run100mMaxSeconds: targets?.run100mMaxSeconds ?? "",
    run1600mMaxSeconds: targets?.run1600mMaxSeconds ?? "",
    shotPutMinMeters: targets?.shotPutMinMeters ?? "",
  });
  const ownEntry = entries.find((entry) => entry.studentId === ownStudentId && entry.date === selectedDate);

  useEffect(() => {
    setForm(ownEntry ? normalizeGroundEntry(ownEntry) : createEmptyGroundForm());
    setFormError("");
  }, [ownEntry, selectedDate]);

  useEffect(() => {
    setStandardForm({
      run100mMaxSeconds: targets?.run100mMaxSeconds ?? "",
      run1600mMaxSeconds: targets?.run1600mMaxSeconds ?? "",
      shotPutMinMeters: targets?.shotPutMinMeters ?? "",
    });
  }, [targets]);

  const studentsById = new Map(managedStudents.map((student) => [student.id, student]));
  const selectedLogs = entries.filter((entry) => entry.date === selectedDate && studentsById.has(entry.studentId));
  const orphanedLogs = user.role === "admin"
    ? entries.filter((entry) => entry.date === selectedDate && !studentsById.has(entry.studentId))
    : [];
  const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const validRuns = (entry) => normalizeGroundEntry(entry).runs
    .filter((run) => Number(run.distanceMeters) > 0 && Number(run.timeSeconds) > 0)
    .map((run) => ({ distanceMeters: Number(run.distanceMeters), timeSeconds: Number(run.timeSeconds) }));
  const validThrows = (entry) => normalizeGroundEntry(entry).shotPutThrows
    .map((attempt) => Number(attempt.distanceMeters))
    .filter((distance) => Number.isFinite(distance) && distance > 0);
  const runAverageForDistance = (entry, distance) => average(validRuns(entry)
    .filter((run) => run.distanceMeters === distance)
    .map((run) => run.timeSeconds));
  const shotPutAverageForEntry = (entry) => average(validThrows(entry));
  const getTarget = (value) => value === null || value === "" || value === undefined || !Number.isFinite(Number(value))
    ? null
    : Number(value);
  const target100m = getTarget(targets?.run100mMaxSeconds);
  const target1600m = getTarget(targets?.run1600mMaxSeconds);
  const targetShotPut = getTarget(targets?.shotPutMinMeters);

  function formatNumber(value) {
    const number = Number(value);
    return Number.isInteger(number) ? String(number) : number.toFixed(1);
  }

  function formatRunTime(seconds) {
    if (seconds < 60) return `${formatNumber(seconds)} s`;
    const minutes = Math.floor(seconds / 60);
    const remainder = formatNumber(seconds % 60).padStart(2, "0");
    return `${minutes}m ${remainder}s`;
  }

  function getRunSummary(entry) {
    return normalizeGroundEntry(entry).runs
      .filter((run) => Number(run.timeSeconds) > 0)
      .map((run) => Number(run.distanceMeters) > 0
        ? `${formatNumber(run.distanceMeters)} m: ${formatRunTime(Number(run.timeSeconds))}`
        : `${t("Run time (distance not recorded)")}: ${formatRunTime(Number(run.timeSeconds))}`)
      .join(" · ") || "—";
  }

  function getShotPutSummary(entry) {
    const throws = validThrows(entry);
    return throws.length ? `${throws.length} ${t("throws")} · avg ${formatNumber(average(throws))} m` : "—";
  }

  function getBestWorstSummary(entry, activity) {
    if (!entry) return "—";
    if (activity === "shotPut") {
      const throws = validThrows(entry);
      return throws.length
        ? `${t("Best")}: ${formatNumber(Math.max(...throws))} m · ${t("Worst")}: ${formatNumber(Math.min(...throws))} m`
        : "—";
    }
    const distance = Number(activity);
    const times = validRuns(entry).filter((run) => run.distanceMeters === distance).map((run) => run.timeSeconds);
    return times.length
      ? `${t("Best")}: ${formatRunTime(Math.min(...times))} · ${t("Worst")}: ${formatRunTime(Math.max(...times))}`
      : "—";
  }

  function getOtherActivitySummary(entry) {
    return normalizeGroundEntry(entry).otherActivities
      .filter((activity) => activity.name || activity.details)
      .map((activity) => [activity.name, activity.details].filter(Boolean).join(": "))
      .join(" · ") || "—";
  }

  function getAssessment(entry, student) {
    if (!entry) return { text: t("No submission"), tone: "neutral", run100mLow: false, run1600mLow: false, shotPutLow: false };
    const batchEntries = selectedLogs
      .filter((item) => studentsById.get(item.studentId)?.batch === student.batch);
    const batchRunAverage = (distance) => average(batchEntries
      .map((item) => runAverageForDistance(item, distance))
      .filter((value) => value !== null));
    const batchShotPutAverage = average(batchEntries
      .map(shotPutAverageForEntry)
      .filter((value) => value !== null));
    const own100m = runAverageForDistance(entry, 100);
    const own1600m = runAverageForDistance(entry, 1600);
    const ownShotPut = shotPutAverageForEntry(entry);
    const baseline100m = target100m ?? batchRunAverage(100);
    const baseline1600m = target1600m ?? batchRunAverage(1600);
    const baselineShotPut = targetShotPut ?? batchShotPutAverage;
    const run100mLow = own100m !== null && baseline100m !== null && own100m > baseline100m;
    const run1600mLow = own1600m !== null && baseline1600m !== null && own1600m > baseline1600m;
    const shotPutLow = ownShotPut !== null && baselineShotPut !== null && ownShotPut < baselineShotPut;
    if (!run100mLow && !run1600mLow && !shotPutLow) {
      return { text: t("On track"), tone: "success", run100mLow, run1600mLow, shotPutLow };
    }
    const missedSetStandard = (target100m !== null && run100mLow)
      || (target1600m !== null && run1600mLow)
      || (targetShotPut !== null && shotPutLow);
    return {
      text: t(missedSetStandard ? "Below standard" : "Below average"),
      tone: "warning",
      run100mLow,
      run1600mLow,
      shotPutLow,
    };
  }

  function submitStudentEntry(event) {
    event.preventDefault();
    const runRows = form.runs.filter((run) => run.timeSeconds !== "" || ![100, 1600].includes(Number(run.distanceMeters)));
    if (runRows.some((run) => run.distanceMeters === "" || run.timeSeconds === "")) {
      setFormError(t("Enter both distance and time for each running entry."));
      return;
    }
    if (runRows.some((run) => !Number.isFinite(Number(run.distanceMeters)) || !Number.isFinite(Number(run.timeSeconds)) || Number(run.distanceMeters) <= 0 || Number(run.distanceMeters) > 50000 || Number(run.timeSeconds) <= 0 || Number(run.timeSeconds) > 3600)) {
      setFormError(t("Enter both distance and time for each running entry."));
      return;
    }
    const throwRows = form.shotPutThrows.filter((attempt) => attempt.distanceMeters !== "");
    if (throwRows.some((attempt) => !Number.isFinite(Number(attempt.distanceMeters)) || Number(attempt.distanceMeters) <= 0 || Number(attempt.distanceMeters) > 30)) {
      setFormError(t("Enter a positive distance for each shot-put throw."));
      return;
    }
    const activityRows = form.otherActivities.filter((activity) => activity.name.trim() || activity.details.trim());
    if (activityRows.some((activity) => !activity.name.trim())) {
      setFormError(t("Please name each custom activity before saving."));
      return;
    }
    if (!runRows.length && !throwRows.length && !activityRows.length) {
      setFormError(t("Training log must include at least one completed activity."));
      return;
    }
    onSaveEntry({
      id: ownEntry?.id || `${ownStudentId}-${selectedDate}`,
      studentId: ownStudentId,
      name: user.name,
      batch: ownStudent?.batch || t("Unassigned batch"),
      date: selectedDate,
      runs: runRows.map((run) => ({
        id: run.id,
        distanceMeters: Number(run.distanceMeters),
        timeSeconds: Number(run.timeSeconds),
      })),
      shotPutThrows: throwRows.map((attempt) => ({
        id: attempt.id,
        distanceMeters: Number(attempt.distanceMeters),
      })),
      otherActivities: activityRows.map((activity) => ({
        id: activity.id,
        name: activity.name.trim(),
        details: activity.details.trim(),
      })),
      notes: form.notes.trim(),
    });
    setFormError("");
  }

  function submitStandards(event) {
    event.preventDefault();
    onSaveTargets({
      run100mMaxSeconds: standardForm.run100mMaxSeconds === "" ? null : Number(standardForm.run100mMaxSeconds),
      run1600mMaxSeconds: standardForm.run1600mMaxSeconds === "" ? null : Number(standardForm.run1600mMaxSeconds),
      shotPutMinMeters: standardForm.shotPutMinMeters === "" ? null : Number(standardForm.shotPutMinMeters),
    });
  }

  function formatDate(date) {
    return new Date(`${date}T00:00:00`).toLocaleDateString(
      locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN",
      { day: "numeric", month: "short", year: "numeric" },
    );
  }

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

  if (isStudent) {
    const ownEntries = entries
      .filter((entry) => entry.studentId === ownStudentId)
      .sort((left, right) => right.date.localeCompare(left.date));
    const allOwnRuns = ownEntries.flatMap(validRuns);
    const averageOwn100m = average(allOwnRuns.filter((run) => run.distanceMeters === 100).map((run) => run.timeSeconds));
    const averageOwn1600m = average(allOwnRuns.filter((run) => run.distanceMeters === 1600).map((run) => run.timeSeconds));
    const ownThrows = ownEntries.flatMap(validThrows);
    const averageOwnShotPut = average(ownThrows);

    return <div className="ground-page">
      <div className="page-intro">
        <div><h1>{t("Daily ground training")}</h1></div>
      </div>
      <div className="ground-student-layout">
        <section className="panel ground-entry-panel">
          <div className="panel-heading"><div><h2>{t("Today's training log")}</h2><p>{t("Choose a date and enter your completed practice. You can update your entry for that day.")}</p></div><div className={`ground-entry-state ${ownEntry ? "is-saved" : ""}`}><span />{t(ownEntry ? "Your entry for this date is already saved." : "No entry for this date yet.")}</div></div>
          <form className="ground-entry-form" onSubmit={submitStudentEntry}>
            <label className="field-label">{t("Training date")}<input type="date" value={selectedDate} max={today} onChange={(event) => setSelectedDate(event.target.value)} required /></label>
            <GroundActivityTabs form={form} updateActivityRow={updateActivityRow} removeActivityRow={removeActivityRow} addActivityRow={addActivityRow} locale={locale} />
            <label className="field-label ground-notes-field">{t("Practice notes (optional)")}<textarea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} rows="3" maxLength="300" placeholder={t("Practice notes (optional)")} /></label>
            {formError && <div className="form-error ground-form-error">{formError}</div>}
            <div className="ground-form-footer"><span>{t("Batch")}: <b>{ownStudent?.batch ? t(ownStudent.batch) : t("Unassigned batch")}</b></span><button className="button button-dark" type="submit"><Check size={15} />{t(ownEntry ? "Update daily log" : "Save daily log")}</button></div>
          </form>
        </section>
        <section className="ground-student-stats">
          <div className="metric-card"><div className="metric-top"><span>{t("Recorded sessions")}</span><span className="metric-icon metric-green"><CalendarDays size={16} /></span></div><div className="metric-value">{ownEntries.length}</div><div className="metric-foot">{t("Your recent training")}</div></div>
          <div className="metric-card"><div className="metric-top"><span>{t("Average 100 m")}</span><span className="metric-icon metric-blue"><Timer size={16} /></span></div><div className="metric-value">{averageOwn100m === null ? "—" : formatRunTime(averageOwn100m)}</div><div className="metric-foot">{t("100 m time")}</div></div>
          <div className="metric-card"><div className="metric-top"><span>{t("Average 1600 m")}</span><span className="metric-icon metric-violet"><Timer size={16} /></span></div><div className="metric-value">{averageOwn1600m === null ? "—" : formatRunTime(averageOwn1600m)}</div><div className="metric-foot">{t("1600 m time")}</div></div>
          <div className="metric-card"><div className="metric-top"><span>{t("Shot-put throw average")}</span><span className="metric-icon metric-amber"><Target size={16} /></span></div><div className="metric-value">{averageOwnShotPut === null ? "—" : `${formatNumber(averageOwnShotPut)} m`}</div><div className="metric-foot">{ownThrows.length} {t("Total throws").toLowerCase()}</div></div>
        </section>
      </div>
      <section className="panel ground-history-panel">
        <div className="panel-heading"><div><h2>{t("Your recent training")}</h2><p>{t("Review your saved daily practice records.")}</p></div></div>
        <div className="ground-table-scroll"><table className="ground-table"><thead><tr><th>{t("Training date")}</th><th>{t("Running distances & times")}</th><th>{t("Shot-put throws / average")}</th><th>{t("Other activities")}</th><th>{t("Notes")}</th></tr></thead><tbody>
          {ownEntries.slice(0, 7).map((entry) => <tr key={entry.id}><td><b>{formatDate(entry.date)}</b></td><td>{getRunSummary(entry)}</td><td>{getShotPutSummary(entry)}</td><td>{getOtherActivitySummary(entry)}</td><td>{entry.notes || t("No notes")}</td></tr>)}
          {ownEntries.length === 0 && <tr><td className="ground-empty" colSpan="5">{t("No training entries for this date yet.")}</td></tr>}
        </tbody></table></div>
      </section>
    </div>;
  }

  const submittedIds = new Set(selectedLogs.map((entry) => entry.studentId));
  const needsAttention = managedStudents
    .map((student) => ({ student, entry: selectedLogs.find((item) => item.studentId === student.id) }))
    .filter(({ student, entry }) => entry && getAssessment(entry, student).tone === "warning");
  const rows = managedStudents
    .map((student) => {
      const entry = selectedLogs.find((item) => item.studentId === student.id);
      return { student, entry, assessment: getAssessment(entry, student) };
    })
    .filter(({ student, entry }) => `${student.name} ${student.batchName || student.batch || ""} ${entry ? getRunSummary(entry) : ""} ${entry ? getShotPutSummary(entry) : ""} ${entry ? getOtherActivitySummary(entry) : ""} ${entry?.notes || ""}`.toLowerCase().includes(search.toLowerCase()));

  return <div className="ground-page">
    <div className="page-intro">
      <div><h1>{t("Daily reports")}</h1></div>
      <label className="ground-date-control"><CalendarDays size={16} /><span>{t("Training date")}</span><input type="date" value={selectedDate} max={today} onChange={(event) => setSelectedDate(event.target.value)} /></label>
    </div>
    <section className="panel ground-reports-panel">
      <div className="records-toolbar">
        <div className="records-count"><b>{t(user.role === "teacher" ? "My assigned students" : "All enrolled students")}</b><span> · {formatDate(selectedDate)}</span></div>
        <label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search records...")} /></label>
      </div>
      <div className="ground-activity-tabs ground-report-tabs" role="tablist" aria-label={t("Training activities")}>
        {[["100", "100 m"], ["1600", "1600 m"], ["shotPut", "Shot put"], ["other", "Other"]].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={activeReportTab === id} className={activeReportTab === id ? "active" : ""} onClick={() => setActiveReportTab(id)}>{t(label)}</button>)}
      </div>
      <div className="ground-table-scroll"><table className="ground-table ground-admin-table"><thead><tr><th>{t("Student")}</th><th>{t("Batch")}</th><th>{t(activeReportTab === "other" ? "Other activities" : activeReportTab === "shotPut" ? "Shot put" : activeReportTab === "100" ? "100 m" : "1600 m")}</th><th>{t("Assessment")}</th><th>{t("Notes")}</th><th>{t("Actions")}</th></tr></thead><tbody>
        {rows.map(({ student, entry, assessment }) => <tr key={student.id}>
          <td><div className="ground-student-cell"><Avatar {...student} /><div><b>{student.name}</b><small>{student.id}</small></div></div></td>
          <td>{t(student.batchName || student.batch || "Deleted batch")}</td>
          <td className={(activeReportTab === "shotPut" && assessment.shotPutLow) || (activeReportTab === "100" && assessment.run100mLow) || (activeReportTab === "1600" && assessment.run1600mLow) ? "ground-low-value" : ""}>{activeReportTab === "other" ? (entry ? getOtherActivitySummary(entry) : "—") : getBestWorstSummary(entry, activeReportTab)}</td>
          <td><span className={`ground-assessment ground-${assessment.tone}`}><i />{assessment.text}</span></td>
          <td className="ground-note-cell">{entry?.notes || "—"}</td>
          <td><button type="button" className="ground-edit-entry-button" title={t(entry ? "Edit training log" : "Add training log")} aria-label={`${t(entry ? "Edit training log" : "Add training log")} — ${student.name}`} onClick={() => setAdminEditing({ student, entry, date: selectedDate })}><Settings2 size={15} /></button></td>
        </tr>)}
        {orphanedLogs.map((entry) => <tr key={`orphan-${entry.id}`}>
          <td>{t("Deleted student")}</td><td>{t("Deleted batch")}</td>
          <td>{activeReportTab === "other" ? getOtherActivitySummary(entry) : activeReportTab === "shotPut" ? getShotPutSummary(entry) : getRunSummary(entry)}</td>
          <td>—</td><td>{entry.notes || "—"}</td><td>—</td>
        </tr>)}
        {rows.length === 0 && orphanedLogs.length === 0 && <tr><td className="ground-empty" colSpan="6">{managedStudents.length ? t("No student records match your search.") : t("No training entries for this date yet.")}</td></tr>}
      </tbody></table></div>
      <div className="ground-table-footer"><span>{t("Reports submitted")}: <b>{submittedIds.size}</b> / {managedStudents.length}</span><span>{needsAttention.length} {t("Needs attention").toLowerCase()}</span></div>
    </section>
    {adminEditing && <AdminGroundEntryModal student={adminEditing.student} entry={adminEditing.entry} date={adminEditing.date} onClose={() => setAdminEditing(null)} onSaveEntry={onSaveEntry} locale={locale} />}
  </div>;
}
