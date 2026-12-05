import { useEffect, useState } from "react";
import { CalendarDays, Check, ClipboardCheck } from "lucide-react";


import { translate } from "../../../shared/i18n/index.js";
import { localDateKey, attendanceDateKey } from "../../../shared/utils/index.js";

import { Avatar, StatusPill } from "../../../shared/components/ui/index.js";


export function ClassAttendance({ user, students, batches = [], records, onSave, locale }) {
  const t = (value) => translate(locale, value);
  const today = localDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState(today);
  const [statuses, setStatuses] = useState({});
  const [error, setError] = useState("");
  const canManageAttendance = user.role === "admin" || user.role === "teacher";
  const teacherBatchNames = new Set(batches.filter((batch) => batch.trainer === user.name).map((batch) => batch.name));
  const managedStudents = user.role === "teacher"
    ? students.filter((student) => teacherBatchNames.has(student.batch))
    : students;
  const ownStudent = students.find((student) => student.name === user.name);
  const ownRecords = records.filter((record) => ownStudent
    ? record.studentId === ownStudent.id || (!record.studentId && record.name === user.name)
    : record.name === user.name);
  const visibleRecords = user.role === "teacher"
    ? records.filter((record) => teacherBatchNames.has(record.batch))
    : records;
  const monthRecords = (canManageAttendance ? visibleRecords : ownRecords).filter((record) => attendanceDateKey(record.date).startsWith(selectedMonth));
  const dayRecords = visibleRecords.filter((record) => attendanceDateKey(record.date) === selectedDate);
  const [selectedCourse, setSelectedCourse] = useState("All courses");
  const [selectedSession, setSelectedSession] = useState("All batches");
  const [selectedTrainer, setSelectedTrainer] = useState(user.role === "teacher" ? user.name : "All trainers");
  const relevantBatches = user.role === "teacher" ? batches.filter((batch) => teacherBatchNames.has(batch.name)) : batches;
  const courses = [...new Set([...relevantBatches.map((batch) => batch.course), ...managedStudents.map((student) => student.course)].filter(Boolean))];
  const trainers = [...new Set(relevantBatches.map((batch) => batch.trainer).filter(Boolean))];
  const availableBatches = [...new Set(relevantBatches
    .filter((batch) => selectedCourse === "All courses" || batch.course === selectedCourse)
    .filter((batch) => selectedTrainer === "All trainers" || batch.trainer === selectedTrainer)
    .map((batch) => batch.name)
    .filter(Boolean))];
  const studentBatch = (student) => batches.find((batch) => batch.name === student.batch);
  const visibleStudents = managedStudents.filter((student) =>
    (selectedCourse === "All courses" || student.course === selectedCourse)
    && (selectedSession === "All batches" || student.batch === selectedSession)
    && (selectedTrainer === "All trainers" || studentBatch(student)?.trainer === selectedTrainer));
  const orphanedDayRecords = canManageAttendance
    ? dayRecords.filter((record) => !managedStudents.some((student) => record.studentId
      ? student.id === record.studentId
      : student.name === record.name))
    : [];
  const displayBatch = (batchName) => batchName && batches.some((batch) => batch.name === batchName)
    ? t(batchName)
    : t("Deleted batch");
  const daysInMonth = new Date(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0).getDate();
  const latestDateInMonth = selectedMonth === currentMonth ? today : `${selectedMonth}-${String(daysInMonth).padStart(2, "0")}`;

  useEffect(() => {
    const savedStatuses = Object.fromEntries(dayRecords.map((record) => {
      const student = students.find((item) => item.id === record.studentId || item.name === record.name);
      return student ? [student.id, record.status] : null;
    }).filter(Boolean));
    setStatuses(savedStatuses);
    setError("");
  }, [selectedDate, records, students]);

  function changeMonth(month) {
    if (!month) return;
    setSelectedMonth(month);
    setSelectedDate(`${month}-01`);
  }

  function saveSelectedDate() {
    const now = new Date();
    const time = now.toLocaleTimeString(locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const marked = visibleStudents.filter((student) => statuses[student.id]).map((student) => ({
      id: `${student.id}-${selectedDate}`,
      studentId: student.id,
      name: student.name,
      batch: student.batch,
      date: selectedDate,
      time: ["Absent", "Leave"].includes(statuses[student.id]) ? "—" : time,
      status: statuses[student.id],
    }));
    if (marked.length === 0) {
      setError(t("Please mark attendance for at least one student."));
      return;
    }
    onSave(selectedDate, marked, visibleStudents.map((student) => student.id));
  }

  const presentCount = monthRecords.filter((record) => record.status === "Present").length;
  const absentCount = monthRecords.filter((record) => record.status === "Absent").length;
  const leaveCount = monthRecords.filter((record) => record.status === "Leave").length;
  const formatDate = (date) => new Date(`${attendanceDateKey(date)}T12:00:00`).toLocaleDateString(
    locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN",
    { day: "numeric", month: "short", year: "numeric" },
  );

  return <div className="data-page attendance-page">
    <div className="page-intro">
      <div><h1>{t("Attendance")}</h1></div>
      <label className="attendance-month-control"><CalendarDays size={16} /><span>{t("Choose month")}</span><input type="month" value={selectedMonth} max={currentMonth} onChange={(event) => changeMonth(event.target.value)} /></label>
    </div>
    {!canManageAttendance ? <>
      <div className="attendance-month-metrics">
        <div className="metric-card"><div className="metric-top">{t("Present days")}</div><div className="metric-value">{presentCount}</div></div>
        <div className="metric-card"><div className="metric-top">{t("Absent days")}</div><div className="metric-value">{absentCount}</div></div>
        <div className="metric-card"><div className="metric-top">{t("Leave days")}</div><div className="metric-value">{leaveCount}</div></div>
      </div>
      <section className="panel records-panel">
        <div className="panel-heading attendance-history-heading"><div><h2>{t("Your monthly attendance")}</h2><p>{ownStudent ? displayBatch(ownStudent.batch) : t("Deleted student")}</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t("Date")}</th><th>{t("Batch")}</th><th>{t("Attendance")}</th></tr></thead><tbody>
          {monthRecords.sort((a, b) => attendanceDateKey(b.date).localeCompare(attendanceDateKey(a.date))).map((record) => <tr key={record.id}><td>{formatDate(record.date)}</td><td>{displayBatch(record.batch)}</td><td><StatusPill locale={locale}>{record.status}</StatusPill></td></tr>)}
          {monthRecords.length === 0 && <tr><td className="empty-row" colSpan="3">{t("No attendance records for this month.")}</td></tr>}
        </tbody></table></div>
      </section>
    </> : <>
      <section className="panel attendance-admin-panel">
        <div className="attendance-admin-toolbar">
          <div><h2>{t("Attendance for")} {formatDate(selectedDate)}</h2></div>
          <div className="attendance-admin-controls">
            <label className="attendance-date-control"><CalendarDays size={15} /><input type="date" value={selectedDate} min={`${selectedMonth}-01`} max={latestDateInMonth} onChange={(event) => setSelectedDate(event.target.value)} /></label>
            <label className="attendance-session-control"><span>{t("Course")}</span><select value={selectedCourse} onChange={(event) => { setSelectedCourse(event.target.value); setSelectedSession("All batches"); }}><option value="All courses">{t("All courses")}</option>{courses.map((course) => <option key={course} value={course}>{t(course)}</option>)}</select></label>
            <label className="attendance-session-control"><span>{t("Batch")}</span><select value={selectedSession} onChange={(event) => setSelectedSession(event.target.value)}><option value="All batches">{t("All batches")}</option>{availableBatches.map((batch) => <option key={batch} value={batch}>{t(batch)}</option>)}</select></label>
            <label className="attendance-session-control"><span>{t("Trainer")}</span><select value={selectedTrainer} onChange={(event) => { setSelectedTrainer(event.target.value); setSelectedSession("All batches"); }}><option value="All trainers">{t("All trainers")}</option>{trainers.map((trainer) => <option key={trainer} value={trainer}>{trainer}</option>)}</select></label>
          </div>
        </div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t("Student")}</th><th>{t("Batch")}</th><th>{t("Attendance")}</th></tr></thead><tbody>
          {visibleStudents.map((student) => <tr key={student.id}><td><div className="person-cell"><Avatar {...student} /><b>{student.name}</b></div></td><td>{t(student.batch)}</td><td><div className="attendance-status-options" role="group" aria-label={`${t("Select attendance status")} — ${student.name}`}>
            {[["Absent", "A"], ["Present", "P"], ["Leave", "L"]].map(([status, abbreviation]) => <label key={status} className={`attendance-status-option ${statuses[student.id] === status ? "selected" : ""} attendance-option-${abbreviation.toLowerCase()}`} title={t(status)}>
              <input type="radio" name={`attendance-${student.id}`} value={status} checked={statuses[student.id] === status} aria-label={`${t(status)} (${abbreviation}) — ${student.name}`} onChange={() => setStatuses((current) => ({ ...current, [student.id]: status }))} />
              <span>{abbreviation}</span>
            </label>)}
          </div></td></tr>)}
          {orphanedDayRecords.map((record) => <tr key={`orphan-${record.id}`}><td>{t("Deleted student")}</td><td>{displayBatch(record.batch)}</td><td><StatusPill locale={locale}>{record.status}</StatusPill></td></tr>)}
          {visibleStudents.length === 0 && <tr><td className="empty-row" colSpan="3">{t("No records found. Try adjusting your search or filters.")}</td></tr>}
        </tbody></table></div>
        <div className="attendance-save-footer">{error && <span className="form-error" role="alert">{error}</span>}<button className="button button-dark" onClick={saveSelectedDate}><Check size={15} />{t("Save attendance")}</button></div>
      </section>
      <div className="attendance-month-summary"><ClipboardCheck size={17} /><span><b>{t("Attendance by month")}</b> · {monthRecords.length} {t("records")} · {presentCount} {t("Present")}, {absentCount} {t("Absent")}, {leaveCount} {t("Leave")}</span></div>
    </>}
  </div>;
}
