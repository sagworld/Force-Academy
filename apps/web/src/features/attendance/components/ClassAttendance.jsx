import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ClipboardCheck } from "lucide-react";
import { istDateKey } from "../../../../../../shared/dates.js";
import { translate } from "../../../shared/i18n/index.js";
import { StatusPill } from "../../../shared/components/ui/index.js";
import {
  getAttendanceList,
  getAttendanceRoster,
  getAttendanceSummary,
} from "../services/attendanceService.js";

const attendanceStatuses = [
  ["Present", "P", "p"],
  ["Absent", "A", "a"],
  ["Leave", "L", "l"],
];

function firstDayOfMonth(month) {
  return `${month}-01`;
}

function lastDayOfMonth(month) {
  const [year, value] = month.split("-").map(Number);
  const day = new Date(Date.UTC(year, value, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function formatDate(value, locale) {
  if (!value) return "—";
  return new Date(`${value}T12:00:00`).toLocaleDateString(
    locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN",
    { day: "numeric", month: "short", year: "numeric" },
  );
}

function errorMessage(error, fallback) {
  return error?.status >= 400 && error.status < 500 && error.message
    ? error.message
    : fallback;
}

export function ClassAttendance({ user, courses = [], batches = [], onSave, locale }) {
  const t = (value) => translate(locale, value);
  const today = istDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const canManageAttendance = user.role === "admin" || user.role === "teacher";
  const [sessionType, setSessionType] = useState("academy");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState(today);
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth(currentMonth));
  const [dateTo, setDateTo] = useState(today);
  const [roster, setRoster] = useState([]);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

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
    if (!canManageAttendance) return;
    if (!availableCourses.length) {
      setSelectedCourseId("");
      return;
    }
    if (!availableCourses.some((course) => course.id === selectedCourseId)) {
      setSelectedCourseId(availableCourses[0].id);
    }
  }, [availableCourses, canManageAttendance, selectedCourseId]);

  useEffect(() => {
    if (!canManageAttendance) return;
    if (!filteredBatches.length) {
      setSelectedBatchId("");
      return;
    }
    if (!filteredBatches.some((batch) => batch.id === selectedBatchId)) {
      setSelectedBatchId(filteredBatches[0].id);
    }
  }, [canManageAttendance, filteredBatches, selectedBatchId]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        if (canManageAttendance) {
          if (sessionType === "academy" && !selectedBatchId) {
            setRoster([]);
            setSummary(null);
            return;
          }
          const monthEnd = selectedMonth === currentMonth ? today : lastDayOfMonth(selectedMonth);
          const [nextRoster, nextSummary] = await Promise.all([
            getAttendanceRoster(selectedBatchId, selectedDate, {
              sessionType,
              ...(sessionType === "academy" && selectedCourseId ? { courseId: selectedCourseId } : {}),
            }),
            getAttendanceSummary({
              sessionType,
              ...(sessionType === "academy" ? { batchId: selectedBatchId } : {}),
              from: firstDayOfMonth(selectedMonth),
              to: monthEnd,
            }),
          ]);
          if (active) {
            setRoster(nextRoster);
            setSummary(nextSummary);
          }
        } else {
          const [nextRecords, nextSummary] = await Promise.all([
            getAttendanceList({
              sessionType,
              from: dateFrom,
              to: dateTo,
              page: 1,
              pageSize: 100,
              sort: "date:desc",
            }),
            getAttendanceSummary({
              sessionType,
              studentId: user.studentId,
              from: dateFrom,
              to: dateTo,
            }),
          ]);
          if (active) {
            setRecords(nextRecords);
            setSummary(nextSummary);
          }
        }
      } catch (error) {
        if (active) setLoadError(errorMessage(error, t("Could not load attendance. Please try again.")));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [
    canManageAttendance, currentMonth, dateFrom, dateTo, refreshKey,
    selectedBatchId, selectedCourseId, selectedDate, selectedMonth,
    sessionType, today, user.studentId,
  ]);

  useEffect(() => {
    setStatuses(Object.fromEntries(
      roster
        .filter((record) => record.attendanceStatus)
        .map((record) => [record.studentId, record.attendanceStatus]),
    ));
    setSaveError("");
  }, [roster]);

  const present = Number(summary?.present ?? 0);
  const absent = Number(summary?.absent ?? 0);
  const leave = Number(summary?.leave ?? 0);
  const total = Number(summary?.total ?? 0);
  const teacherMinDate = dateOffset(today, -7);

  function changeMonth(month) {
    if (!month) return;
    setSelectedMonth(month);
    if (user.role !== "teacher") {
      setSelectedDate(month === currentMonth ? today : firstDayOfMonth(month));
    }
  }

  async function saveSelectedDate() {
    const marked = roster
      .filter((student) => statuses[student.studentId])
      .map((student) => ({ studentId: student.studentId, status: statuses[student.studentId] }));
    if (marked.length === 0) {
      setSaveError(t("Please mark attendance for at least one student."));
      return;
    }
    setSaveError("");
    try {
      await onSave(selectedDate, sessionType === "academy" ? selectedBatchId : null, marked, {
        sessionType,
      });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setSaveError(errorMessage(error, t("Could not save attendance. Please try again.")));
    }
  }

  function markAllPresent() {
    setStatuses(Object.fromEntries(roster.map((student) => [student.studentId, "Present"])));
    setSaveError("");
  }

  return <div className="data-page attendance-page">
    <div className="page-intro">
      <div><h1>{t("Attendance")}</h1></div>
      {canManageAttendance
        ? <label className="attendance-month-control">
          <CalendarDays size={16} /><span>{t("Choose month")}</span>
          <input type="month" value={selectedMonth} max={currentMonth} onChange={(event) => changeMonth(event.target.value)} />
        </label>
        : <div className="attendance-date-control">
          <CalendarDays size={16} />
          <label>{t("From")} <input type="date" value={dateFrom} max={dateTo || today} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label>{t("To")} <input type="date" value={dateTo} min={dateFrom} max={today} onChange={(event) => setDateTo(event.target.value)} /></label>
        </div>}
    </div>

    <div className="page-tabs attendance-session-tabs" role="tablist" aria-label={t("Attendance sections")}>
      {[["academy", "Academy"], ["ground", "Ground"]].map(([tabKey, label]) => (
        <button
          key={tabKey}
          type="button"
          role="tab"
          aria-selected={sessionType === tabKey}
          className={sessionType === tabKey ? "active" : ""}
          onClick={() => setSessionType(tabKey)}
        >
          {t(label)}
        </button>
      ))}
    </div>

    {loadError && <div className="form-error" role="alert">
      {loadError}
      <button type="button" className="button button-outline" onClick={() => setRefreshKey((value) => value + 1)}>
        {t("Retry")}
      </button>
    </div>}
    {loading && <div role="status">{t("Loading...")}</div>}

    {canManageAttendance ? <section className="panel attendance-admin-panel">
      <div className="attendance-admin-toolbar">
        <div>
          <h2>
            {t(sessionType === "academy" ? "Academy attendance for" : "Ground attendance for")} {formatDate(selectedDate, locale)}
          </h2>
          {sessionType === "ground" && <p>{t("All active students")}</p>}
        </div>
        <div className="attendance-admin-controls">
          <label className="attendance-date-control">
            <CalendarDays size={15} />
            <input
              type="date"
              value={selectedDate}
              min={user.role === "teacher" ? teacherMinDate : firstDayOfMonth(selectedMonth)}
              max={today}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </label>
          {sessionType === "academy" && <>
            <label className="attendance-session-control"><span>{t("Course")}</span>
              <select value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)}>
                {availableCourses.map((course) => (
                  <option key={course.id} value={course.id}>{course.name || t("Unnamed course")}</option>
                ))}
              </select>
            </label>
            <label className="attendance-session-control"><span>{t("Batch")}</span>
              <select value={selectedBatchId} onChange={(event) => setSelectedBatchId(event.target.value)}>
                {filteredBatches.length
                  ? filteredBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>{batch.name || t("Unnamed batch")}</option>
                  ))
                  : <option value="">{t("No batch")}</option>}
              </select>
            </label>
          </>}
        </div>
      </div>
      {user.role === "teacher" && <div className="attendance-month-summary">
        {t("Teachers may edit attendance only within the last 7 days.")}
      </div>}
      <div className="table-scroll"><table className="data-table">
        <thead>
          <tr>
            <th>{t("Student")}</th>
            {sessionType === "ground" && <th>{t("Course")}</th>}
            <th>{t("Batch")}</th>
            <th>{t("Attendance")}</th>
          </tr>
        </thead>
        <tbody>
          {roster.map((student) => <tr key={student.studentId}>
            <td><b>{student.name || t("Unknown student")}</b></td>
            {sessionType === "ground" && <td>{student.courseName || "—"}</td>}
            <td>{student.batchName || batches.find((batch) => batch.id === student.batchId)?.name || "—"}</td>
            <td><div className="attendance-status-options" role="group" aria-label={`${t("Select attendance status")} — ${student.name || t("Unknown student")}`}>
              {attendanceStatuses.map(([status, abbreviation, style]) => <label
                key={status}
                className={`attendance-status-option ${statuses[student.studentId] === status ? "selected" : ""} attendance-option-${style}`}
                title={t(status)}
              >
                <input
                  type="radio"
                  name={`attendance-${student.studentId}`}
                  value={status}
                  checked={statuses[student.studentId] === status}
                  aria-label={`${t(status)} — ${student.name || t("Unknown student")}`}
                  onChange={() => setStatuses((current) => ({ ...current, [student.studentId]: status }))}
                />
                <span>{abbreviation}</span>
              </label>)}
            </div></td>
          </tr>)}
          {!loading && roster.length === 0 && <tr>
            <td className="empty-row" colSpan={sessionType === "ground" ? 4 : 3}>
              {t(sessionType === "academy"
                ? "No active students are assigned to this batch."
                : "No active students found.")}
            </td>
          </tr>}
        </tbody>
      </table></div>
      <div className="attendance-save-footer">
        {saveError && <span className="form-error" role="alert">{saveError}</span>}
        <button type="button" className="button button-outline" onClick={markAllPresent} disabled={!roster.length}>
          {t("Mark all present")}
        </button>
        <button
          type="button"
          className="button button-dark"
          onClick={saveSelectedDate}
          disabled={(sessionType === "academy" && !selectedBatchId) || !roster.length || loading}
        >
          <Check size={15} />{t("Save attendance")}
        </button>
      </div>
    </section> : <section className="panel records-panel">
      <div className="panel-heading attendance-history-heading">
        <div><h2>{t("Your attendance history")}</h2><p>{formatDate(dateFrom, locale)} – {formatDate(dateTo, locale)}</p></div>
      </div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>{t("Date")}</th><th>{t("Batch")}</th><th>{t("Attendance")}</th></tr></thead>
        <tbody>
          {records.map((record) => <tr key={record.id}>
            <td>{formatDate(record.date, locale)}</td>
            <td>{record.batchName || "—"}</td>
            <td><StatusPill locale={locale}>{record.status}</StatusPill></td>
          </tr>)}
          {!loading && records.length === 0 && <tr><td className="empty-row" colSpan="3">{t("No attendance records for this date range.")}</td></tr>}
        </tbody>
      </table></div>
    </section>}

    {canManageAttendance && <div className="attendance-month-summary">
      <ClipboardCheck size={17} />
      <span><b>{t("Attendance by month")}</b> · {total} {t("records")} · {present} {t("Present")}, {absent} {t("Absent")}, {leave} {t("Leave")} · {summary?.percentage ?? "—"}{summary?.percentage === null || summary?.percentage === undefined ? "" : "%"}</span>
    </div>}
  </div>;
}
