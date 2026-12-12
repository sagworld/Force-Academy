import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { istDateKey } from "../../../../../../shared/dates.js";
import { translate } from "../../../shared/i18n/index.js";
import { Avatar } from "../../../shared/components/ui/index.js";
import { getAttendanceForStudent, getAttendanceSummary } from "../../attendance/index.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_STYLES = {
  Present: { className: "is-present", short: "P" },
  Absent: { className: "is-absent", short: "A" },
  Leave: { className: "is-leave", short: "L" },
  Late: { className: "is-late", short: "La" },
};

function monthDays(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    year,
    monthNumber,
    totalDays: new Date(Date.UTC(year, monthNumber, 0)).getUTCDate(),
    startWeekday: new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay(),
  };
}

function shiftMonth(month, delta) {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(month, locale) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 15)).toLocaleDateString(
    locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
}

export function StudentAttendanceModal({ student, onClose, locale }) {
  const t = (value) => translate(locale, value);
  const today = istDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [sessionType, setSessionType] = useState("academy");
  const [recordsByDate, setRecordsByDate] = useState({});
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSelectedMonth(currentMonth);
    setSessionType("academy");
  }, [currentMonth, student.id]);

  useEffect(() => {
    let active = true;
    const { totalDays } = monthDays(selectedMonth);
    const from = `${selectedMonth}-01`;
    const to = `${selectedMonth}-${String(totalDays).padStart(2, "0")}`;
    setLoading(true);
    setError("");
    Promise.all([
      getAttendanceForStudent(student.id, {
        sessionType,
        from,
        to,
        page: 1,
        pageSize: 100,
        sort: "date:asc",
      }),
      getAttendanceSummary({ studentId: student.id, sessionType, from, to }),
    ]).then(([records, nextSummary]) => {
      if (!active) return;
      const map = {};
      for (const item of records) {
        if (item.date) map[item.date] = item.status;
      }
      setRecordsByDate(map);
      setSummary(nextSummary);
    }).catch((caughtError) => {
      console.error("Could not load student attendance calendar.", caughtError);
      if (active) setError(t("Could not load attendance. Please try again."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [selectedMonth, sessionType, student.id]);

  const { totalDays, startWeekday } = monthDays(selectedMonth);
  const leadingBlanks = Array.from({ length: startWeekday }, (_, index) => index);
  const days = Array.from({ length: totalDays }, (_, index) => {
    const day = index + 1;
    const dateKey = `${selectedMonth}-${String(day).padStart(2, "0")}`;
    return {
      day,
      dateKey,
      status: recordsByDate[dateKey] || null,
      isToday: dateKey === today,
    };
  });

  const present = Number(summary?.present ?? 0);
  const absent = Number(summary?.absent ?? 0);
  const leave = Number(summary?.leave ?? 0);
  const late = Number(summary?.late ?? 0);
  const totalMarked = Number(summary?.total ?? 0);
  const percentage = summary?.percentage === null || summary?.percentage === undefined
    ? "—"
    : `${summary.percentage}%`;

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="student-overview-modal student-attendance-modal" role="dialog" aria-modal="true" aria-labelledby="student-attendance-heading">
      <div className="modal-heading">
        <div className="student-overview-title">
          <Avatar {...student} size="large" />
          <div>
            <span className="modal-kicker">{t("ATTENDANCE CALENDAR")}</span>
            <h2 id="student-attendance-heading">{student.name}</h2>
            <p>{student.prn ? `${student.prn} · ` : ""}{student.courseName || student.course || "—"}{student.batchName || student.batch ? ` · ${student.batchName || student.batch}` : ""}</p>
          </div>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close dialog")}><X size={19} /></button>
      </div>

      <div className="student-overview-tabs" role="tablist" aria-label={t("Attendance sections")}>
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

      <div className="student-overview-body">
        <div className="attendance-calendar-toolbar">
          <div className="attendance-month-nav">
            <button
              type="button"
              className="button button-outline"
              onClick={() => setSelectedMonth((month) => shiftMonth(month, -1))}
              aria-label={t("Previous month")}
            >
              <ChevronLeft size={15} />
            </button>
            <strong className="attendance-month-title">{formatMonthLabel(selectedMonth, locale)}</strong>
            <button
              type="button"
              className="button button-outline"
              disabled={selectedMonth >= currentMonth}
              onClick={() => setSelectedMonth((month) => shiftMonth(month, 1))}
              aria-label={t("Next month")}
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <label className="attendance-month-picker">
            <CalendarDays size={14} />
            <input
              type="month"
              value={selectedMonth}
              max={currentMonth}
              aria-label={t("Choose month")}
              onChange={(event) => event.target.value && setSelectedMonth(event.target.value)}
            />
          </label>
        </div>

        <div className="attendance-calendar-legend" aria-label={t("Attendance status legend")}>
          {(late > 0 ? ["Present", "Absent", "Leave", "Late"] : ["Present", "Absent", "Leave"]).map((status) => (
            <span key={status} className={`attendance-legend-item ${STATUS_STYLES[status].className}`}>
              <i />
              {t(status)}
            </span>
          ))}
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {loading && <p className="student-overview-empty" role="status">{t("Loading...")}</p>}

        <div className="attendance-calendar-grid" role="grid" aria-label={formatMonthLabel(selectedMonth, locale)}>
          {WEEKDAYS.map((day) => (
            <div key={day} className="attendance-calendar-weekday" role="columnheader">{t(day)}</div>
          ))}
          {leadingBlanks.map((blank) => (
            <div key={`blank-${blank}`} className="attendance-calendar-cell is-empty" aria-hidden="true" />
          ))}
          {days.map(({ day, dateKey, status, isToday }) => {
            const meta = status ? STATUS_STYLES[status] : null;
            return (
              <div
                key={dateKey}
                className={`attendance-calendar-cell ${meta ? meta.className : ""} ${isToday ? "is-today" : ""}`}
                title={status ? `${dateKey}: ${t(status)}` : dateKey}
                aria-label={status ? `${dateKey}: ${t(status)}` : dateKey}
              >
                <span className="attendance-day-number">{day}</span>
                {meta && <span className="attendance-day-badge">{meta.short}</span>}
              </div>
            );
          })}
        </div>

        <div className="student-overview-section">
          <h3>{t("Monthly overview")} · {formatMonthLabel(selectedMonth, locale)}</h3>
          <div className="attendance-calendar-overview">
            <div className="attendance-overview-card is-present">
              <span>{t("Present")}</span>
              <b>{present}</b>
            </div>
            <div className="attendance-overview-card is-absent">
              <span>{t("Absent")}</span>
              <b>{absent}</b>
            </div>
            <div className="attendance-overview-card is-leave">
              <span>{t("Leave")}</span>
              <b>{leave}</b>
            </div>
            {late > 0 && <div className="attendance-overview-card is-late">
              <span>{t("Late")}</span>
              <b>{late}</b>
            </div>}
            <div className="attendance-overview-card">
              <span>{t("Attendance rate")}</span>
              <b>{percentage}</b>
              <small>{t("Total marked")}: {totalMarked}</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
