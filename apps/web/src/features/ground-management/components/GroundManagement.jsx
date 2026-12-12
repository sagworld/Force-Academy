import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronDown, Filter, Search, Settings2, Target, Timer } from "lucide-react";

import { translate } from "../../../shared/i18n/index.js";
import { createEmptyGroundForm, localDateKey, newGroundRowId, normalizeGroundEntry } from "../../../shared/utils/index.js";
import {
  combineDistanceCentimeters,
  combineTimeSeconds,
  splitDistanceCentimeters,
  splitTimeSeconds,
} from "../utils/activityUnits.js";

import { AdminGroundEntryModal } from "./AdminGroundEntryModal.jsx";
import { getGroundComparison } from "../services/groundLogService.js";

const RUNNING_TABS = new Set(["100", "5000", "10000", "1600"]);
const REPORT_TABS = [
  ["1600", "1600 m"],
  ["100", "100 m"],
  ["shotPut", "Shot put"],
  ["5000", "5 km"],
  ["10000", "Long run"],
  ["other", "Other"],
];

function formatDistanceLabel(distanceMeters, t) {
  if (distanceMeters === 5000) return t("5 km");
  if (distanceMeters === 10000) return t("Long run");
  return `${distanceMeters} m`;
}

function getInitialInlineValues(entry, tab) {
  if (!entry) return { first: "", second: "" };
  const normalized = normalizeGroundEntry(entry);
  if (RUNNING_TABS.has(tab)) {
    const distance = Number(tab);
    const times = normalized.runs
      .filter((run) => Number(run.distanceMeters) === distance && run.timeSeconds !== "" && Number(run.timeSeconds) > 0)
      .map((run) => Number(run.timeSeconds));
    if (!times.length) return { first: "", second: "" };
    const best = Math.min(...times);
    const worst = Math.max(...times);
    return {
      first: String(Number(best.toFixed(2))),
      second: times.length > 1 ? String(Number(worst.toFixed(2))) : "",
    };
  }
  if (tab === "shotPut") {
    const distances = normalized.shotPutThrows
      .filter((attempt) => attempt.distanceMeters !== "" && Number(attempt.distanceMeters) > 0)
      .map((attempt) => Number(attempt.distanceMeters));
    if (!distances.length) return { first: "", second: "" };
    const best = Math.max(...distances);
    const worst = Math.min(...distances);
    return {
      first: String(Number(best.toFixed(2))),
      second: distances.length > 1 ? String(Number(worst.toFixed(2))) : "",
    };
  }
  const firstOther = normalized.otherActivities.find((item) => item.name || item.details);
  return {
    first: firstOther?.name || "",
    second: firstOther?.details || "",
  };
}

export function GroundManagement({
  user, students, courses = [], batches = [], entries, search, setSearch, onSaveEntry, locale,
}) {
  const t = (value) => translate(locale, value);
  const today = localDateKey(new Date());
  const isStudent = user.role === "student";
  const managedStudents = students;
  const ownStudent = students.find((student) => student.id === user.studentId);
  const ownStudentId = ownStudent?.id || user.studentId;
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [adminEditing, setAdminEditing] = useState(null);
  const [activeReportTab, setActiveReportTab] = useState("1600");
  const [comparisonRows, setComparisonRows] = useState([]);
  const [comparisonError, setComparisonError] = useState("");
  const [drafts, setDrafts] = useState({});
  const [savingStudentId, setSavingStudentId] = useState(null);
  const [inlineError, setInlineError] = useState("");
  const ownEntry = entries.find((entry) => entry.studentId === ownStudentId && entry.date === selectedDate);

  const availableCourses = useMemo(() => {
    const batchCourseIds = new Set(batches.map((batch) => batch.courseId).filter(Boolean));
    const filtered = courses.filter((course) => batchCourseIds.has(course.id));
    return filtered.length ? filtered : courses;
  }, [batches, courses]);

  const filteredBatches = useMemo(() => (
    selectedCourseId
      ? batches.filter((batch) => batch.courseId === selectedCourseId)
      : batches
  ), [batches, selectedCourseId]);

  useEffect(() => {
    if (selectedBatchId && !filteredBatches.some((batch) => batch.id === selectedBatchId)) {
      setSelectedBatchId("");
    }
  }, [filteredBatches, selectedBatchId]);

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
  }, [batches, entries, isStudent, selectedDate, locale]);

  const studentsById = new Map(managedStudents.map((student) => [student.id, student]));
  const batchesById = new Map(batches.map((batch) => [batch.id, batch]));
  const orphanedLogs = user.role === "admin" && !selectedCourseId && !selectedBatchId
    ? entries.filter((entry) => entry.date === selectedDate && !studentsById.has(entry.studentId))
    : [];

  function formatRunTime(seconds) {
    const parts = splitTimeSeconds(seconds);
    return `${parts.minutes} ${t("min")} ${parts.seconds.padStart(2, "0")} ${t("sec")}`;
  }

  function formatShotPutDistance(distanceMeters) {
    const parts = splitDistanceCentimeters(distanceMeters);
    return `${parts.metres} m ${parts.centimetres} cm`;
  }

  function getRunSummary(entry) {
    return normalizeGroundEntry(entry).runs
      .filter((run) => Number(run.timeSeconds) > 0)
      .map((run) => Number(run.distanceMeters) > 0
        ? `${formatDistanceLabel(Number(run.distanceMeters), t)}: ${formatRunTime(Number(run.timeSeconds))}`
        : `${t("Run time (distance not recorded)")}: ${formatRunTime(Number(run.timeSeconds))}`)
      .join(" · ") || "—";
  }

  function getShotPutSummary(entry) {
    const throws = entry?.shotPutThrows || [];
    const average = entry?.analysis?.shotPut?.average;
    return throws.length && average != null
      ? `${throws.length} ${t("throws")} · avg ${formatShotPutDistance(average)}`
      : "—";
  }

  function getOtherActivitySummary(entry) {
    return normalizeGroundEntry(entry).otherActivities
      .filter((activity) => activity.name || activity.details)
      .map((activity) => [activity.name, activity.details].filter(Boolean).join(": "))
      .join(" · ") || "—";
  }

  function formatDate(date) {
    return new Date(`${date}T00:00:00`).toLocaleDateString(
      locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN",
      { day: "numeric", month: "short", year: "numeric" },
    );
  }

  function draftKey(studentId) {
    return `${studentId}|${selectedDate}|${activeReportTab}`;
  }

  function getRowValues(studentId, entry) {
    const key = draftKey(studentId);
    return drafts[key] ?? getInitialInlineValues(entry, activeReportTab);
  }

  function updateRowValue(studentId, entry, field, value) {
    const key = draftKey(studentId);
    setInlineError("");
    setDrafts((current) => {
      const base = current[key] ?? getInitialInlineValues(entry, activeReportTab);
      return { ...current, [key]: { ...base, [field]: value } };
    });
  }

  function updateUnitPart(studentId, entry, field, part, value) {
    const currentValue = getRowValues(studentId, entry)[field];
    const parts = isRunningTab
      ? { ...splitTimeSeconds(currentValue), [part]: value }
      : { ...splitDistanceCentimeters(currentValue), [part]: value };
    const combinedValue = isRunningTab
      ? combineTimeSeconds(parts.minutes, parts.seconds)
      : combineDistanceCentimeters(parts.metres, parts.centimetres);
    updateRowValue(studentId, entry, field, combinedValue);
  }

  function renderMeasurementInput(values, field, header, student, entry) {
    const isTime = isRunningTab;
    const parts = isTime
      ? splitTimeSeconds(values[field])
      : splitDistanceCentimeters(values[field]);
    const firstPart = isTime ? "minutes" : "metres";
    const secondPart = isTime ? "seconds" : "centimetres";
    const firstUnit = isTime ? t("min") : "m";
    const secondUnit = isTime ? t("sec") : "cm";
    const firstInputMax = isTime ? "600" : "100";
    const secondInputMax = isTime ? "59.99" : "99";
    const secondInputStep = isTime ? "0.01" : "1";

    return <div className="ground-inline-field ground-inline-pair">
      <input
        type="number"
        min="0"
        max={firstInputMax}
        step="1"
        aria-label={`${header} ${firstUnit} — ${student.name}`}
        value={parts[firstPart]}
        onChange={(event) => updateUnitPart(student.id, entry, field, firstPart, event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && void saveInlineRow(student, entry)}
      />
      <span>{firstUnit}</span>
      <input
        type="number"
        min="0"
        max={secondInputMax}
        step={secondInputStep}
        aria-label={`${header} ${secondUnit} — ${student.name}`}
        value={parts[secondPart]}
        onChange={(event) => updateUnitPart(student.id, entry, field, secondPart, event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && void saveInlineRow(student, entry)}
      />
      <span>{secondUnit}</span>
    </div>;
  }

  async function saveInlineRow(student, entry) {
    const { first, second } = getRowValues(student.id, entry);
    const baseForm = entry ? normalizeGroundEntry(entry) : createEmptyGroundForm();
    const existingRuns = baseForm.runs
      .filter((run) => run.distanceMeters !== "" && run.timeSeconds !== "" && Number(run.timeSeconds) > 0)
      .map((run) => ({
        id: run.id,
        distanceMeters: Number(run.distanceMeters),
        timeSeconds: Number(run.timeSeconds),
      }));
    const existingThrows = baseForm.shotPutThrows
      .filter((attempt) => attempt.distanceMeters !== "" && Number(attempt.distanceMeters) > 0)
      .map((attempt) => ({
        id: attempt.id,
        distanceMeters: Number(attempt.distanceMeters),
      }));
    const existingOthers = baseForm.otherActivities
      .filter((activity) => activity.name && activity.name.trim())
      .map((activity) => ({
        id: activity.id,
        name: activity.name.trim(),
        details: (activity.details || "").trim(),
      }));

    let nextRuns = existingRuns;
    let nextThrows = existingThrows;
    let nextOthers = existingOthers;

    if (RUNNING_TABS.has(activeReportTab)) {
      const distance = Number(activeReportTab);
      const inputs = [first, second].map((item) => String(item).trim()).filter(Boolean);
      if (!inputs.length) {
        setInlineError(t("Enter at least one value before saving."));
        return;
      }
      const secondsList = [];
      for (const raw of inputs) {
        const seconds = Number(raw);
        if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 36000) {
          setInlineError(t("Enter valid running time in minutes and seconds."));
          return;
        }
        secondsList.push(Number(seconds.toFixed(2)));
      }
      nextRuns = [
        ...existingRuns.filter((run) => run.distanceMeters !== distance),
        ...secondsList.map((timeSeconds) => ({
          id: newGroundRowId("run"),
          distanceMeters: distance,
          timeSeconds,
        })),
      ];
    } else if (activeReportTab === "shotPut") {
      const inputs = [first, second].map((item) => String(item).trim()).filter(Boolean);
      if (!inputs.length) {
        setInlineError(t("Enter at least one value before saving."));
        return;
      }
      const metresList = [];
      for (const raw of inputs) {
        const metres = Number(raw);
        if (!Number.isFinite(metres) || metres <= 0 || metres > 100) {
          setInlineError(t("Enter valid shot-put distance (0.01 to 100 metres)."));
          return;
        }
        metresList.push(Number(metres.toFixed(2)));
      }
      nextThrows = metresList.map((distanceMeters) => ({
        id: newGroundRowId("throw"),
        distanceMeters,
      }));
    } else {
      const name = String(first).trim();
      const details = String(second).trim();
      if (!name) {
        setInlineError(t("Please name each custom activity before saving."));
        return;
      }
      nextOthers = [
        { id: existingOthers[0]?.id || newGroundRowId("activity"), name, details },
        ...existingOthers.slice(1),
      ];
    }

    setInlineError("");
    setSavingStudentId(student.id);
    try {
      await onSaveEntry({
        id: entry?.id || `${student.id}-${selectedDate}`,
        studentId: student.id,
        name: student.name,
        batch: student.batch || t("Unassigned batch"),
        date: selectedDate,
        runs: nextRuns,
        shotPutThrows: nextThrows,
        otherActivities: nextOthers,
        notes: baseForm.notes.trim(),
      });
      const key = draftKey(student.id);
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    } catch (error) {
      setInlineError(error?.message || t("Could not save the daily training log. Please try again."));
    } finally {
      setSavingStudentId(null);
    }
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
    const knownStudent = studentsById.get(record.studentId);
    const batchCourseId = batchesById.get(record.batchId)?.courseId || "";
    const student = knownStudent
      ? { ...knownStudent, courseId: knownStudent.courseId || batchCourseId }
      : {
        id: record.studentId,
        name: record.studentName,
        courseId: batchCourseId,
        batchId: record.batchId,
        batch: record.batchName,
        batchName: record.batchName,
      };
    const entry = record.log || null;
    return { student, entry };
  });
  const comparisonIds = new Set(rows.map(({ student }) => student.id));
  const unassignedRows = managedStudents
    .filter((student) => !student.batchId && !comparisonIds.has(student.id))
    .map((student) => ({
      student,
      entry: null,
    }));
  const scopedRows = [...rows, ...unassignedRows]
    .filter(({ student }) => {
      const courseId = student.courseId || batchesById.get(student.batchId)?.courseId || "";
      if (selectedCourseId && courseId !== selectedCourseId) return false;
      if (selectedBatchId && student.batchId !== selectedBatchId) return false;
      return true;
    });
  const reportRows = scopedRows
    .filter(({ student, entry }) => `${student.name} ${student.batchName || student.batch || ""} ${entry ? getRunSummary(entry) : ""} ${entry ? getShotPutSummary(entry) : ""} ${entry ? getOtherActivitySummary(entry) : ""} ${entry?.notes || ""}`.toLowerCase().includes(search.toLowerCase()));
  const submittedIds = new Set(scopedRows.filter(({ entry }) => entry).map(({ student }) => student.id));

  const isRunningTab = RUNNING_TABS.has(activeReportTab);
  const isShotPutTab = activeReportTab === "shotPut";
  const firstColHeader = isRunningTab
    ? `${t("Best")} (${t("min")} / ${t("sec")})`
    : isShotPutTab
      ? `${t("Best")} (m / cm)`
      : t("Activity");
  const secondColHeader = isRunningTab
    ? `${t("Worst")} (${t("min")} / ${t("sec")})`
    : isShotPutTab
      ? `${t("Worst")} (m / cm)`
      : t("Details");

  return <div className="ground-page">
    <div className="page-intro">
      <div><h1>{t("Daily reports")}</h1></div>
      <label className="ground-date-control"><CalendarDays size={16} /><span>{t("Training date")}</span><input type="date" value={selectedDate} max={today} onChange={(event) => setSelectedDate(event.target.value)} /></label>
    </div>
    <section className="panel ground-reports-panel">
      <div className="records-toolbar">
        <div className="records-count"><b>{t(user.role === "teacher" ? "My assigned students" : "All enrolled students")}</b><span> · {formatDate(selectedDate)}</span></div>
        <div className="toolbar-actions">
          <label className="table-search">
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search records...")} />
          </label>
          <label className="filter-control">
            <Filter size={15} />
            <select
              aria-label={t("Course")}
              value={selectedCourseId}
              onChange={(event) => setSelectedCourseId(event.target.value)}
            >
              <option value="">{t("All courses")}</option>
              {availableCourses.map((course) => (
                <option key={course.id} value={course.id}>{course.name}</option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
          <label className="filter-control">
            <Filter size={15} />
            <select
              aria-label={t("Batch")}
              value={selectedBatchId}
              onChange={(event) => setSelectedBatchId(event.target.value)}
            >
              <option value="">{t("All batches")}</option>
              {filteredBatches.map((batch) => (
                <option key={batch.id} value={batch.id}>{batch.name}</option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
        </div>
      </div>
      {user.role === "teacher" && <div className="attendance-month-summary">
        {t("Teachers may edit ground logs only within the last 7 days.")}
      </div>}
      <div className="ground-activity-tabs ground-report-tabs" role="tablist" aria-label={t("Training activities")}>
        {REPORT_TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={activeReportTab === id} className={activeReportTab === id ? "active" : ""} onClick={() => { setActiveReportTab(id); setInlineError(""); }}>{t(label)}</button>)}
      </div>
      {inlineError && <div className="form-error ground-inline-error" role="alert">{inlineError}</div>}
      <div className="ground-table-scroll"><table className="ground-table ground-admin-table"><thead><tr><th>{t("Student")}</th><th>{firstColHeader}</th><th>{secondColHeader}</th><th className="actions-heading">{t("Actions")}</th></tr></thead><tbody>
        {reportRows.map(({ student, entry }) => {
          const values = getRowValues(student.id, entry);
          const isDirty = Boolean(drafts[draftKey(student.id)]);
          const isSavingRow = savingStudentId === student.id;
          return <tr key={student.id}>
            <td><div className="ground-student-cell"><div><b>{student.name}</b></div></div></td>
            <td>
              {isRunningTab || isShotPutTab
                ? renderMeasurementInput(values, "first", firstColHeader, student, entry)
                : <input
                  type="text"
                  className="ground-inline-text"
                  maxLength="80"
                  aria-label={`${firstColHeader} — ${student.name}`}
                  value={values.first}
                  placeholder={t("Activity")}
                  onChange={(event) => updateRowValue(student.id, entry, "first", event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && void saveInlineRow(student, entry)}
                />}
            </td>
            <td>
              {isRunningTab || isShotPutTab
                ? renderMeasurementInput(values, "second", secondColHeader, student, entry)
                : <input
                  type="text"
                  className="ground-inline-text"
                  maxLength="500"
                  aria-label={`${secondColHeader} — ${student.name}`}
                  value={values.second}
                  placeholder={t("Details")}
                  onChange={(event) => updateRowValue(student.id, entry, "second", event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && void saveInlineRow(student, entry)}
                />}
            </td>
            <td><div className="row-actions ground-row-actions">
              <button
                type="button"
                className={`button ${isDirty ? "button-dark" : "button-outline"} ground-row-save-button`}
                disabled={isSavingRow || !student.batchId}
                title={!student.batchId ? t("Assign a batch before saving ground logs") : t("Save")}
                onClick={() => void saveInlineRow(student, entry)}
              >
                <Check size={13} /> {t(isSavingRow ? "Saving..." : "Save")}
              </button>
              <button
                type="button"
                className="ground-edit-entry-button"
                title={t(entry ? "Edit training log" : "Add training log")}
                aria-label={`${t(entry ? "Edit training log" : "Add training log")} — ${student.name}`}
                onClick={() => setAdminEditing({ student, entry, date: selectedDate })}
              >
                <Settings2 size={15} />
              </button>
            </div></td>
          </tr>;
        })}
        {orphanedLogs.map((entry) => <tr key={`orphan-${entry.id}`}>
          <td>{t("Deleted student")}</td>
          <td colSpan="2">{activeReportTab === "other" ? getOtherActivitySummary(entry) : activeReportTab === "shotPut" ? getShotPutSummary(entry) : getRunSummary(entry)}</td>
          <td><div className="row-actions">—</div></td>
        </tr>)}
        {comparisonError && <tr><td className="ground-empty" colSpan="4">{comparisonError}</td></tr>}
        {reportRows.length === 0 && orphanedLogs.length === 0 && !comparisonError && <tr><td className="ground-empty" colSpan="4">{scopedRows.length ? t("No student records match your search.") : t("No training entries for this date yet.")}</td></tr>}
      </tbody></table></div>
      <div className="ground-table-footer"><span>{t("Reports submitted")}: <b>{submittedIds.size}</b> / {scopedRows.length}</span></div>
    </section>
    {adminEditing && <AdminGroundEntryModal student={adminEditing.student} entry={adminEditing.entry} date={adminEditing.date} initialTab={activeReportTab} onClose={() => setAdminEditing(null)} onSaveEntry={onSaveEntry} locale={locale} />}
  </div>;
}
