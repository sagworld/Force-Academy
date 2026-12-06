import { useEffect, useState } from "react";
import { CalendarDays, Search, Settings2, Target, Timer } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, normalizeGroundEntry } from "../../../shared/utils/index.js";

import { Avatar } from "../../../shared/components/ui/index.js";
import { AdminGroundEntryModal } from "./AdminGroundEntryModal.jsx";
import { getGroundComparison } from "../services/groundLogService.js";

export function GroundManagement({ user, students, batches = [], entries, targets, search, setSearch, onSaveEntry, onSaveTargets, locale }) {
  const t = (value) => translate(locale, value);
  const today = localDateKey(new Date());
  const isStudent = user.role === "student";
  const managedStudents = students;
  const ownStudent = students.find((student) => student.id === user.studentId);
  const ownStudentId = ownStudent?.id || user.studentId;
  const [selectedDate, setSelectedDate] = useState(today);
  const [adminEditing, setAdminEditing] = useState(null);
  const [activeReportTab, setActiveReportTab] = useState("100");
  const [comparisonRows, setComparisonRows] = useState([]);
  const [comparisonError, setComparisonError] = useState("");
  const [standardForm, setStandardForm] = useState({
    run100mMaxSeconds: targets?.run100mMaxSeconds ?? "",
    run1600mMaxSeconds: targets?.run1600mMaxSeconds ?? "",
    shotPutMinMeters: targets?.shotPutMinMeters ?? "",
  });
  const ownEntry = entries.find((entry) => entry.studentId === ownStudentId && entry.date === selectedDate);

  useEffect(() => {
    if (isStudent) return undefined;
    let active = true;
    setComparisonError("");
    setComparisonRows([]);
    Promise.all(batches.map((batch) => getGroundComparison(batch.id, selectedDate)))
      .then((results) => {
        if (active) setComparisonRows(results.flat());
      })
      .catch((error) => {
        console.error("Could not load ground comparison roster.", error);
        if (active) setComparisonError(t("Could not load ground comparison data. Please try again."));
      });
    return () => { active = false; };
  }, [batches, isStudent, selectedDate, locale]);

  useEffect(() => {
    setStandardForm({
      run100mMaxSeconds: targets?.run100mMaxSeconds ?? "",
      run1600mMaxSeconds: targets?.run1600mMaxSeconds ?? "",
      shotPutMinMeters: targets?.shotPutMinMeters ?? "",
    });
  }, [targets]);

  const studentsById = new Map(managedStudents.map((student) => [student.id, student]));
  const orphanedLogs = user.role === "admin"
    ? entries.filter((entry) => entry.date === selectedDate && !studentsById.has(entry.studentId))
    : [];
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
    const throws = entry?.shotPutThrows || [];
    const average = entry?.analysis?.shotPut?.average;
    return throws.length && average != null
      ? `${throws.length} ${t("throws")} · avg ${formatNumber(average)} m`
      : "—";
  }

  function getBestWorstSummary(entry, activity) {
    if (!entry) return "—";
    if (activity === "shotPut") {
      const metric = entry.analysis?.shotPut;
      return metric
        ? `${t("Best")}: ${formatNumber(metric.best)} m · ${t("Worst")}: ${formatNumber(metric.worst)} m`
        : "—";
    }
    const distance = Number(activity);
    const metric = entry.analysis?.runs?.find((run) => run.distanceMeters === distance);
    return metric
      ? `${t("Best")}: ${formatRunTime(metric.best)} · ${t("Worst")}: ${formatRunTime(metric.worst)}`
      : "—";
  }

  function getOtherActivitySummary(entry) {
    return normalizeGroundEntry(entry).otherActivities
      .filter((activity) => activity.name || activity.details)
      .map((activity) => [activity.name, activity.details].filter(Boolean).join(": "))
      .join(" · ") || "—";
  }

  function getAssessment(analysis) {
    const result = analysis && typeof analysis === "object" ? analysis : null;
    const label = result?.label || "No submission";
    return {
      text: t(label),
      tone: label === "No submission" ? "neutral" : label === "On track" ? "success" : "warning",
      run100mLow: Boolean(result?.runs?.find((run) => run.distanceMeters === 100)?.below),
      run1600mLow: Boolean(result?.runs?.find((run) => run.distanceMeters === 1600)?.below),
      shotPutLow: Boolean(result?.shotPut?.below),
    };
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

  if (isStudent) {
    const ownEntries = entries
      .filter((entry) => entry.studentId === ownStudentId)
      .sort((left, right) => right.date.localeCompare(left.date));
    const latestAnalysis = ownEntries[0]?.analysis;
    const averageOwn100m = latestAnalysis?.runs?.find((run) => run.distanceMeters === 100)?.average ?? null;
    const averageOwn1600m = latestAnalysis?.runs?.find((run) => run.distanceMeters === 1600)?.average ?? null;
    const averageOwnShotPut = latestAnalysis?.shotPut?.average ?? null;
    const ownThrows = ownEntries.reduce((total, entry) => total + (entry.shotPutThrows || []).length, 0);

    return <div className="ground-page">
      <div className="page-intro">
        <div><h1>{t("Daily ground training")}</h1></div>
      </div>
      <div className="ground-student-layout">
        <section className="panel ground-entry-panel">
          <div className="panel-heading"><div><h2>{t("Today's training log")}</h2><p>{t("Choose a date to review your completed practice.")}</p></div><div className={`ground-entry-state ${ownEntry ? "is-saved" : ""}`}><span />{t(ownEntry ? "Your entry for this date is already saved." : "No entry for this date yet.")}</div></div>
          <div className="ground-entry-form">
            <label className="field-label">{t("Training date")}<input type="date" value={selectedDate} max={today} onChange={(event) => setSelectedDate(event.target.value)} required /></label>
            <p>{t("Running distances & times")}: <b>{ownEntry ? getRunSummary(ownEntry) : "—"}</b></p>
            <p>{t("Shot-put throws / average")}: <b>{ownEntry ? getShotPutSummary(ownEntry) : "—"}</b></p>
            <p>{t("Other activities")}: <b>{ownEntry ? getOtherActivitySummary(ownEntry) : "—"}</b></p>
            <label className="field-label ground-notes-field">{t("Practice notes (optional)")}<textarea value={ownEntry?.notes || ""} rows="3" readOnly /></label>
            <div className="ground-form-footer"><span>{t("Batch")}: <b>{ownStudent?.batch ? t(ownStudent.batch) : t("Unassigned batch")}</b></span></div>
          </div>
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

  const rows = comparisonRows.map((record) => {
    const student = studentsById.get(record.studentId) || {
      id: record.studentId,
      name: record.studentName,
      batchId: record.batchId,
      batch: record.batchName,
      batchName: record.batchName,
    };
    const entry = record.log || null;
    return { student, entry, assessment: getAssessment(record.analysis) };
  });
  const comparisonIds = new Set(rows.map(({ student }) => student.id));
  const unassignedRows = managedStudents
    .filter((student) => !student.batchId && !comparisonIds.has(student.id))
    .map((student) => ({
      student,
      entry: null,
      assessment: getAssessment("No submission"),
    }));
  const reportRows = [...rows, ...unassignedRows]
    .filter(({ student, entry }) => `${student.name} ${student.batchName || student.batch || ""} ${entry ? getRunSummary(entry) : ""} ${entry ? getShotPutSummary(entry) : ""} ${entry ? getOtherActivitySummary(entry) : ""} ${entry?.notes || ""}`.toLowerCase().includes(search.toLowerCase()));
  const submittedIds = new Set(rows.filter(({ entry }) => entry).map(({ student }) => student.id));
  const needsAttention = rows.filter(({ assessment }) => assessment.tone === "warning");

  return <div className="ground-page">
    <section className="panel ground-standards-panel">
      <div className="ground-standards-copy">
        <span className="ground-standards-icon"><Target size={16} /></span>
        <div><h2>{t("Performance standards")}</h2><p>{t("If a standard is blank, compare with today's batch average.")}</p></div>
      </div>
      <form className="ground-standards-form" onSubmit={submitStandards}>
        <label className="field-label">{t("100 m maximum time (seconds)")}<input type="number" min="0.1" step="0.1" value={standardForm.run100mMaxSeconds} onChange={(event) => setStandardForm((current) => ({ ...current, run100mMaxSeconds: event.target.value }))} /></label>
        <label className="field-label">{t("1600 m maximum time (seconds)")}<input type="number" min="0.1" step="0.1" value={standardForm.run1600mMaxSeconds} onChange={(event) => setStandardForm((current) => ({ ...current, run1600mMaxSeconds: event.target.value }))} /></label>
        <label className="field-label">{t("Min shot-put distance (metres)")}<input type="number" min="0.1" step="0.1" value={standardForm.shotPutMinMeters} onChange={(event) => setStandardForm((current) => ({ ...current, shotPutMinMeters: event.target.value }))} /></label>
        <button className="button button-outline" type="submit">{t("Save standards")}</button>
      </form>
    </section>
    <div className="page-intro">
      <div><h1>{t("Daily reports")}</h1></div>
      <label className="ground-date-control"><CalendarDays size={16} /><span>{t("Training date")}</span><input type="date" value={selectedDate} max={today} onChange={(event) => setSelectedDate(event.target.value)} /></label>
    </div>
    <section className="panel ground-reports-panel">
      <div className="records-toolbar">
        <div className="records-count"><b>{t(user.role === "teacher" ? "My assigned students" : "All enrolled students")}</b><span> · {formatDate(selectedDate)}</span></div>
        <label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search records...")} /></label>
      </div>
      {user.role === "teacher" && <div className="attendance-month-summary">
        {t("Teachers may edit ground logs only within the last 7 days.")}
      </div>}
      <div className="ground-activity-tabs ground-report-tabs" role="tablist" aria-label={t("Training activities")}>
        {[["100", "100 m"], ["1600", "1600 m"], ["shotPut", "Shot put"], ["other", "Other"]].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={activeReportTab === id} className={activeReportTab === id ? "active" : ""} onClick={() => setActiveReportTab(id)}>{t(label)}</button>)}
      </div>
      <div className="ground-table-scroll"><table className="ground-table ground-admin-table"><thead><tr><th>{t("Student")}</th><th>{t("Batch")}</th><th>{t(activeReportTab === "other" ? "Other activities" : activeReportTab === "shotPut" ? "Shot put" : activeReportTab === "100" ? "100 m" : "1600 m")}</th><th>{t("Assessment")}</th><th>{t("Notes")}</th><th>{t("Actions")}</th></tr></thead><tbody>
        {reportRows.map(({ student, entry, assessment }) => <tr key={student.id}>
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
        {comparisonError && <tr><td className="ground-empty" colSpan="6">{comparisonError}</td></tr>}
        {reportRows.length === 0 && orphanedLogs.length === 0 && !comparisonError && <tr><td className="ground-empty" colSpan="6">{managedStudents.length ? t("No student records match your search.") : t("No training entries for this date yet.")}</td></tr>}
      </tbody></table></div>
      <div className="ground-table-footer"><span>{t("Reports submitted")}: <b>{submittedIds.size}</b> / {managedStudents.length}</span><span>{needsAttention.length} {t("Needs attention").toLowerCase()}</span></div>
    </section>
    {adminEditing && <AdminGroundEntryModal student={adminEditing.student} entry={adminEditing.entry} date={adminEditing.date} onClose={() => setAdminEditing(null)} onSaveEntry={onSaveEntry} locale={locale} />}
  </div>;
}
